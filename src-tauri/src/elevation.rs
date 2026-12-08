use std::{ffi::OsStr, io, os::windows::ffi::OsStrExt};
use windows_sys::Win32::{
    Foundation::{CloseHandle, ERROR_CANCELLED, WAIT_OBJECT_0},
    System::{
        Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE},
        Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE},
    },
    UI::{
        Shell::{
            IsUserAnAdmin, ShellExecuteExW, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS,
            SEE_MASK_NO_CONSOLE, SHELLEXECUTEINFOW,
        },
        WindowsAndMessaging::SW_SHOWNORMAL,
    },
};

const ELEVATION_ATTEMPT: &str = "--elevation-requested";

pub fn is_administrator() -> bool {
    unsafe { IsUserAnAdmin() != 0 }
}

fn quote_argument(output: &mut Vec<u16>, argument: &OsStr) {
    const BACKSLASH: u16 = b'\\' as u16;
    const QUOTE: u16 = b'"' as u16;
    output.push(QUOTE);
    let mut backslashes = 0;
    for character in argument.encode_wide() {
        if character == BACKSLASH {
            backslashes += 1;
        } else {
            let count = if character == QUOTE {
                backslashes * 2 + 1
            } else {
                backslashes
            };
            output.extend(std::iter::repeat_n(BACKSLASH, count));
            output.push(character);
            backslashes = 0;
        }
    }
    output.extend(std::iter::repeat_n(BACKSLASH, backslashes * 2));
    output.push(QUOTE);
}

fn run_as_administrator() -> io::Result<u32> {
    let executable: Vec<u16> = std::env::current_exe()?
        .as_os_str()
        .encode_wide()
        .chain([0])
        .collect();
    let mut parameters: Vec<u16> = ELEVATION_ATTEMPT.encode_utf16().collect();
    for argument in std::env::args_os().skip(1) {
        if argument == ELEVATION_ATTEMPT {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "Windows did not grant administrator privileges",
            ));
        }
        parameters.push(b' ' as u16);
        quote_argument(&mut parameters, &argument);
    }
    parameters.push(0);

    let mut launch = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOASYNC | SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NO_CONSOLE,
        lpVerb: windows_sys::w!("runas"),
        lpFile: executable.as_ptr(),
        lpParameters: parameters.as_ptr(),
        nShow: SW_SHOWNORMAL,
        ..Default::default()
    };
    // Shell verbs can use COM and this startup thread has no message loop yet.
    let initialized = unsafe {
        CoInitializeEx(
            std::ptr::null(),
            (COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) as u32,
        )
    };
    windows_core::HRESULT(initialized)
        .ok()
        .map_err(io::Error::other)?;
    let launched = if unsafe { ShellExecuteExW(&mut launch) } != 0 {
        Ok(())
    } else {
        Err(io::Error::last_os_error())
    };
    unsafe { CoUninitialize() };
    launched?;
    // The previous stable launcher and Tauri Dev both track the process they
    // started. Stay alive for the elevated app's lifetime and relay its exit code.
    let child = launch.hProcess;
    if child.is_null() {
        return Err(io::Error::other("Windows did not return a process handle"));
    }
    let mut code = 0;
    let result = if unsafe { WaitForSingleObject(child, INFINITE) } == WAIT_OBJECT_0
        && unsafe { GetExitCodeProcess(child, &mut code) } != 0
    {
        Ok(code)
    } else {
        Err(io::Error::last_os_error())
    };
    unsafe { CloseHandle(child) };
    result
}

pub fn relaunch() -> ! {
    match run_as_administrator() {
        Ok(code) => std::process::exit(code as i32),
        Err(error) => {
            if error.raw_os_error() != Some(ERROR_CANCELLED as i32) {
                eprintln!("Could not start Aion Companion as administrator: {error}");
            }
            std::process::exit(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{ffi::OsString, os::windows::ffi::OsStringExt, slice};
    use windows_sys::Win32::{Foundation::LocalFree, UI::Shell::CommandLineToArgvW};

    #[test]
    fn elevated_launch_preserves_arguments() {
        let args = [
            "--diagnostics-file",
            "C:\\Logs With Spaces\\",
            "",
            "a\\\"b",
            "ação",
        ];
        let mut command: Vec<u16> = "companion.exe".encode_utf16().collect();
        for argument in args {
            command.push(b' ' as u16);
            quote_argument(&mut command, OsStr::new(argument));
        }
        command.push(0);

        let mut count = 0;
        let parsed = unsafe { CommandLineToArgvW(command.as_ptr(), &mut count) };
        assert!(!parsed.is_null());
        let parsed_args: Vec<_> = unsafe { slice::from_raw_parts(parsed, count as usize) }
            .iter()
            .skip(1)
            .map(|arg| {
                let len = (0..).take_while(|&i| unsafe { *arg.add(i) } != 0).count();
                OsString::from_wide(unsafe { slice::from_raw_parts(*arg, len) })
            })
            .collect();
        unsafe { LocalFree(parsed.cast()) };
        assert_eq!(parsed_args, args.map(OsString::from));
    }
}
