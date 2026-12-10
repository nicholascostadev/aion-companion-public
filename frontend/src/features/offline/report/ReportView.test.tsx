import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { classArt, skillArt } from '../../../lib/gameArt';
import { SETTINGS_FALLBACK } from '../../../lib/offlineNormalize';
import type { ShugoProfile } from '../../../lib/shugo';
import { nativeReport, report } from '../fixtures';
import { ReportView } from './ReportView';

const { copyElementImage } = vi.hoisted(() => ({
  copyElementImage: vi.fn<(element: HTMLElement) => Promise<void>>(),
}));
vi.mock('../../../lib/elementClipboard', () => ({ copyElementImage }));

afterEach(() => {
  cleanup();
  // The skill metric choice is remembered on this computer.
  localStorage.clear();
});
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
/** Unfolds the party's figures for the breakdown that shows. */
const compare = () => fireEvent.click(screen.getByRole('button', { name: 'Compare players' }));

describe('combat report', () => {
  it('summarizes the fight with whole-encounter party DPS and the boss projection', () => {
    render(<ReportView report={report()} settings={SETTINGS_FALLBACK} native />);
    expect(screen.getByRole('heading', { name: 'Test Boss' })).toBeTruthy();
    expect(screen.getByText('whole encounter')).toBeTruthy();
    expect(screen.getByText('Defeated')).toBeTruthy();
    expect(screen.getByText(/Boss killed/)).toBeTruthy();
    // Coverage lists positions as not observed, and native warnings stay visible.
    expect(screen.getByText(/not observed: Positions/)).toBeTruthy();
    expect(screen.getByText('Capture quality: 2 stream gaps.')).toBeTruthy();
  });

  it('writes the same fight figures on a line when its details are the point', () => {
    const { container } = render(
      <ReportView report={report()} settings={SETTINGS_FALLBACK} native dense />,
    );
    expect(container.querySelector('[data-ui="stat-strip"]')).toBeNull();
    const head = within(container.querySelector<HTMLElement>('[data-ui="report-summary"]')!);
    // The first match is the fight's own figure; the boss line repeats one label (Party DPS).
    const figure = (label: string) =>
      head.getAllByText(label, { selector: 'dt' })[0]!.parentElement!.querySelector('dd')!
        .textContent;
    expect(figure('Duration')).toBe('0:30');
    expect(figure('Party damage')).toBe('10K');
    // Party DPS still says it is the whole encounter's, not active time.
    expect(figure('Party DPS')).toBe('333.3 whole encounter');
    expect(figure('Players')).toBe('2');
    // Every recorded death event, as the hero strip counts them: Aria's and the boss's.
    expect(figure('Deaths')).toBe('2');
    // The boss keeps its HP, its state and its projections on its own line.
    expect(head.getByText('Test Boss')).toBeTruthy();
    expect(head.getByText('Defeated')).toBeTruthy();
    expect(head.getByText('Kill in')).toBeTruthy();
    expect(head.getByText('Berserk')).toBeTruthy();
  });

  it('ranks players with observed-denominator rates and approximate activity', () => {
    render(<ReportView report={report()} settings={SETTINGS_FALLBACK} native />);
    compare();
    const table = within(screen.getByRole('table', { name: 'Damage by player' }));
    const aria = table.getByText('Aria').closest('tr')!;
    // Crit 2/4 observed and back 1/2 observed both read 50%, never over all hits.
    expect(within(aria).getAllByText('50.0%')).toHaveLength(2);
    expect(within(aria).getByText('67%').getAttribute('title')).toMatch(/one-second bins/);
    expect(table.getByRole('button', { name: /Active ≈/ })).toBeTruthy();
  });

  it('hides names behind class and rank when privacy is on', () => {
    render(
      <ReportView report={report()} settings={{ ...SETTINGS_FALLBACK, hide_names: true }} native />,
    );
    compare();
    const table = within(screen.getByRole('table', { name: 'Damage by player' }));
    expect(table.queryByText('Aria')).toBeNull();
    expect(table.getAllByText('You').length).toBeGreaterThan(0);
    expect(table.getByText('Cleric 2')).toBeTruthy();
  });

  it('pins a known leak: the player picker writes your class beside "You" while names are hidden', () => {
    // Kept as found and reported: PlayerSelect adds every class to the option, yours included,
    // though the hidden name, emblem and colour keep it private.
    render(
      <ReportView report={report()} settings={{ ...SETTINGS_FALLBACK, hide_names: true }} native />,
    );
    // Combat details switch players with tabs that keep the class private; the picker of
    // the other per-player views is the one that leaks.
    tab('Rotation');
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toContain('You · Ranger');
  });

  it('breaks skills down with unknown rates shown as dashes, and variant choices in the detail', () => {
    render(<ReportView report={report()} settings={SETTINGS_FALLBACK} native />);
    fireEvent.click(screen.getByRole('button', { name: /^Metrics/ }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Visible metrics' })).getByRole('button', {
        name: 'All',
      }),
    );
    const rows = within(screen.getByRole('list', { name: /skill breakdown/ }));
    const volley = rows.getByRole('button', { name: 'Volley' }).closest('li')!;
    expect(within(volley).getAllByText('—').length).toBeGreaterThan(3);
    expect(rows.getByText('Lv 2')).toBeTruthy();
    // A variant choice is a fact of the opened skill, never a tag crowding its row.
    expect(rows.queryByText('Variant choice 12')).toBeNull();
    fireEvent.click(rows.getByRole('button', { name: 'Snipe' }));
    expect(rows.getByText('Variant choice 12')).toBeTruthy();
  });

  it('shows original class and skill artwork beside their written names', () => {
    const [aria, bryn] = nativeReport.players;
    const [top, ...rest] = aria!.skills;
    const chanter = report({
      players: [
        {
          ...aria!,
          class: 'Chanter',
          skills: [{ ...top!, id: 18060000, name: 'Impactful Crush' }, ...rest],
        },
        bryn!,
      ],
    });
    render(<ReportView report={chanter} settings={SETTINGS_FALLBACK} native />);
    compare();
    const players = within(screen.getByRole('table', { name: 'Damage by player' }));
    const ariaRow = players.getByText('Aria').closest('tr')!;
    expect(ariaRow.querySelector('img')?.getAttribute('src')).toBe(classArt('Chanter')!.src);
    expect(ariaRow.textContent).toContain('Chanter');
    const rows = within(screen.getByRole('list', { name: /skill breakdown/ }));
    const crush = rows.getByRole('button', { name: 'Impactful Crush' }).closest('li')!;
    expect(crush.querySelector('img')?.getAttribute('src')).toBe(skillArt(18060000)!.src);
    // Without verified art the slot holds the name's initial, never a substitute picture.
    const volley = rows.getByRole('button', { name: 'Volley' }).closest('li')!;
    expect(volley.querySelector('img')).toBeNull();
    expect(volley.querySelector('[data-art="label"]')?.textContent).toBe('V');
  });

  it('separates observed casts from attack-sequence entries and explains a truncated opener', () => {
    render(
      <ReportView
        report={report({ events_truncated: true, event_window_start_ms: 900 })}
        settings={SETTINGS_FALLBACK}
        native
      />,
    );
    expect(screen.getByText(/detailed timeline here starts at 0:00/)).toBeTruthy();
    tab('Rotation');
    expect(screen.getByText(/2 observed casts/)).toBeTruthy();
    expect(screen.getByText(/1 attack-sequence entries/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Opener unavailable' })).toBeTruthy();
    fireEvent.click(screen.getAllByRole('row').find((r) => r.textContent?.includes('Volley'))!);
    expect(screen.getByText(/Attack-sequence entry 2 of 3/)).toBeTruthy();
  });

  it('labels buffs whose end was not observed', () => {
    render(<ReportView report={report()} settings={SETTINGS_FALLBACK} native />);
    fireEvent.click(screen.getByRole('button', { name: 'Buff analysis' }));
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    // The lane wears the mark, and so does the same buff's open-end time in the summary.
    const lanes = within(screen.getByRole('region', { name: 'Buff timeline' }));
    expect(lanes.getByTitle(/counted as active through the report end/)).toBeTruthy();
  });

  it('recaps player deaths and jumps to the timeline', () => {
    render(<ReportView report={report()} settings={SETTINGS_FALLBACK} native />);
    tab('Timeline');
    const deaths = within(screen.getByRole('list', { name: 'Deaths' }));
    expect(deaths.getAllByRole('listitem')).toHaveLength(1);
    expect(deaths.getByText(/1 hits in the last 10s · 300 damage/)).toBeTruthy();
    fireEvent.click(deaths.getByRole('button', { name: 'Show on timeline' }));
    expect(screen.getByRole('tab', { name: 'Timeline' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(screen.getByText(/0:00\.0 – 0:20\.0/)).toBeTruthy();
  });

  it('links the profile of a character whose hit was the last before a death', () => {
    const [aria, bryn] = nativeReport.players;
    const pvp = report({
      players: [aria, { ...bryn!, server_id: 2302 }],
      events: [
        ...nativeReport.events,
        { at_ms: 3900, kind: 'damage', source: 2, target: 1, skill: 17000101, amount: 50 },
      ],
    });
    const onOpenProfile = vi.fn<(profile: ShugoProfile) => void>();
    render(
      <ReportView report={pvp} settings={SETTINGS_FALLBACK} native onOpenProfile={onOpenProfile} />,
    );
    tab('Timeline');
    const deaths = within(screen.getByRole('list', { name: 'Deaths' }));
    expect(deaths.getByText(/last hit from Bryn/)).toBeTruthy();
    fireEvent.click(deaths.getByRole('button', { name: "View Bryn's character profile" }));
    expect(onOpenProfile).toHaveBeenCalledWith({ name: 'Bryn', serverId: 2302 });
    cleanup();
    // A monster's last hit, or hidden names, offer no profile.
    render(
      <ReportView
        report={report()}
        settings={SETTINGS_FALLBACK}
        native
        onOpenProfile={onOpenProfile}
      />,
    );
    tab('Timeline');
    expect(screen.queryByRole('button', { name: /character profile$/ })).toBeNull();
    cleanup();
    render(
      <ReportView
        report={pvp}
        settings={{ ...SETTINGS_FALLBACK, hide_names: true }}
        native
        onOpenProfile={onOpenProfile}
      />,
    );
    tab('Timeline');
    expect(screen.queryByRole('button', { name: /character profile$/ })).toBeNull();
  });

  it('copies a summary through the provided callback', async () => {
    const copy = vi.fn<(multiline: boolean) => Promise<void>>().mockResolvedValue();
    render(
      <ReportView
        report={report()}
        settings={SETTINGS_FALLBACK}
        native

        onCopySummary={copy}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Multi-line' }));
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Copy status' }).textContent).toBe('Copied'),
    );
    expect(copy).toHaveBeenCalledWith(true);
  });
});

describe('ReportView target scope', () => {
  const scope = () => screen.queryByTitle('Targets counted in this report')?.textContent ?? null;
  const trash = {
    id: 51,
    npc_id: 901,
    name: 'Elyos Scout',
    boss: false,
    dummy: false,
    damage: 500,
  };

  it('names the scope the report was read in, and none when it is unknown', () => {
    const view = render(<ReportView report={report()} settings={SETTINGS_FALLBACK} native />);
    expect(scope()).toBeNull();
    view.rerender(<ReportView report={report()} settings={SETTINGS_FALLBACK} native scope="all" />);
    expect(scope()).toBe('All targets');
    view.rerender(
      <ReportView report={report()} settings={SETTINGS_FALLBACK} native scope="boss" />,
    );
    expect(scope()).toBe('Bosses');
  });

  it('reads the Bosses scope as every target for a fight that met no boss or dummy', () => {
    const fight = report({ targets: [trash] });
    render(<ReportView report={fight} settings={SETTINGS_FALLBACK} native scope="boss" />);
    expect(scope()).toBe('All targets');
  });
});

describe('DPS ranking of a saved fight', () => {
  const ranking = () => screen.getByRole('region', { name: 'Players by damage' });
  const rowOf = (name: string) =>
    within(ranking()).getByText(name).closest<HTMLElement>('[data-meter-row]')!;
  const cell = (row: HTMLElement, name: string) =>
    row.querySelector<HTMLElement>(`[data-cell="${name}"]`);

  it('leads Combat details with the meter rows, DPS uptime included, in place of the pebbles', () => {
    const { container } = render(
      <ReportView report={report()} settings={SETTINGS_FALLBACK} native dense ranking />,
    );
    expect(container.querySelector('[data-ui="player-tabs"]')).toBeNull();
    const rows = ranking().querySelectorAll<HTMLElement>('[data-meter-row]');
    // Ranked by damage, with your ME tag and the deaths the game reported beside the name.
    expect([...rows].map((row) => cell(row, 'name')!.textContent)).toEqual(['Aria ME 1', 'Bryn']);
    const aria = rowOf('Aria');
    // Encounter DPS as the summary reports it, the share of the party's damage.
    expect(cell(aria, 'dps')!.textContent).toBe('300');
    expect(cell(aria, 'share')!.textContent).toBe('90.0%');
    // Damage bins at 1, 2 and 6 s of 30 s; the label stays on the row.
    expect(cell(aria, 'uptime')!.textContent).toBe('10%DPS uptime');
    expect(cell(aria, 'uptime')!.title).toMatch(/one-second intervals.*Healing does not count/);
    // Bars are scaled to damage against the leader's.
    const bar = (row: HTMLElement) =>
      parseFloat(row.querySelector<HTMLElement>('.meter-bar')!.style.scale);
    expect(bar(aria)).toBe(1);
    expect(bar(rowOf('Bryn'))).toBeCloseTo(1000 / 9000);
    // Native counted Bryn's damage, but the events do not hold it: unknown, never 0 %.
    expect(cell(rowOf('Bryn'), 'uptime')!.textContent).toBe('—DPS uptime');
  });

  it('chooses whose breakdown shows below', () => {
    render(<ReportView report={report()} settings={SETTINGS_FALLBACK} native ranking />);
    const button = (name: string) =>
      within(ranking()).getByRole('button', { name: `Show the breakdown of ${name}` });
    expect(button('Aria').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(rowOf('Bryn').querySelector<HTMLElement>('.meter-row')!);
    expect(button('Bryn').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('region', { name: 'Bryn whole-fight output' })).toBeTruthy();
  });

  it('reads active DPS in the active mode', () => {
    render(
      <ReportView
        report={report()}
        settings={{ ...SETTINGS_FALLBACK, dps_mode: 'active' }}
        native
        ranking
      />,
    );
    expect(cell(rowOf('Aria'), 'dps')!.textContent).toBe('450');
  });

  it('keeps hidden names, your class and every combat power private', () => {
    render(
      <ReportView
        report={report()}
        settings={{ ...SETTINGS_FALLBACK, hide_names: true }}
        native
        ranking
      />,
    );
    const you = rowOf('You');
    expect(cell(you, 'combat-power')).toBeNull();
    expect(within(you).queryByText('ME')).toBeNull();
    // Your emblem goes; the others keep theirs, as their hidden names already name it.
    expect(you.querySelector('[data-art="class"]')).toBeNull();
    const cleric = rowOf('Cleric 2');
    expect(cleric.querySelector('[data-art="class"]')?.getAttribute('data-class')).toBe('Cleric');
    expect(within(ranking()).queryByText('Aria')).toBeNull();
  });

  it('copies a screenshot of the rows as they show, leaving its buttons out', async () => {
    let finish!: () => void;
    copyElementImage.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    render(
      <ReportView
        report={report()}
        settings={{ ...SETTINGS_FALLBACK, hide_names: true }}
        native
        ranking
      />,
    );
    const button = within(ranking()).getByRole('button', { name: 'Copy screenshot' });
    fireEvent.click(button);
    // The press itself starts the copy, for the clipboard to count it as the user's gesture.
    expect(copyElementImage).toHaveBeenCalledTimes(1);
    const shot = copyElementImage.mock.calls[0]![0];
    // Every row that shows, under the report's privacy choice, and none of the buttons.
    expect(shot.querySelectorAll('[data-meter-row]')).toHaveLength(2);
    expect(within(shot).getByText('You')).toBeTruthy();
    expect(within(shot).queryByText('Aria')).toBeNull();
    expect(shot.contains(button)).toBe(false);
    expect(button.getAttribute('aria-busy')).toBe('true');
    finish();
    const status = within(ranking()).getByRole('status', { name: 'Screenshot copy' });
    await waitFor(() => expect(status.textContent).toBe('Screenshot copied'));
    expect(button.getAttribute('aria-busy')).toBeNull();
  });

  it('says why a screenshot could not be copied', async () => {
    copyElementImage.mockRejectedValueOnce(new Error('Image clipboard unavailable'));
    render(<ReportView report={report()} settings={SETTINGS_FALLBACK} native ranking />);
    fireEvent.click(within(ranking()).getByRole('button', { name: 'Copy screenshot' }));
    const status = within(ranking()).getByRole('status', { name: 'Screenshot copy' });
    await waitFor(() =>
      expect(status.textContent).toBe(
        'Could not copy the screenshot: Error: Image clipboard unavailable',
      ),
    );
  });

  it('is not shown where a report is read outside Logs', () => {
    const { container } = render(
      <ReportView report={report()} settings={SETTINGS_FALLBACK} native />,
    );
    expect(container.querySelector('[data-ui="dps-ranking"]')).toBeNull();
    expect(container.querySelector('[data-ui="player-tabs"]')).not.toBeNull();
  });
});
