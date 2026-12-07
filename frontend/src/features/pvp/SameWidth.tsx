import { cn } from '../../lib/cn';

/**
 * A word in a box as wide as the widest of the words it alternates with (Kill, Assist,
 * Death; dealt, taken), in whichever language is shown, so what follows it in a column of
 * rows starts at the same place on every row. The other words are laid out but invisible,
 * which also keeps them out of the accessibility tree.
 */
export function SameWidth({
  value,
  options,
  className,
}: {
  value: string;
  options: readonly string[];
  className?: string;
}) {
  const words = options.includes(value) ? options : [value, ...options];
  const shown = words.indexOf(value);
  return (
    <span className={cn('inline-grid', className)}>
      {words.map((word, i) => (
        <span
          key={i}
          className={cn('col-start-1 row-start-1', i !== shown && 'invisible')}
          aria-hidden={i === shown ? undefined : true}
        >
          {word}
        </span>
      ))}
    </span>
  );
}
