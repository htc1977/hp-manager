import type { ButtonHTMLAttributes } from 'react';
import { twMerge } from 'tailwind-merge';

const variants = {
  primary: 'bg-accent text-white hover:bg-accent/90',
  secondary:
    'border border-line bg-secondary text-on-secondary hover:bg-[color-mix(in_srgb,var(--color-on-secondary)_8%,var(--color-secondary))]',
  ghost: 'text-ink hover:bg-paper',
} as const;

export function Button({
  className,
  variant = 'primary',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants }) {
  return (
    <button
      type={type}
      className={twMerge(
        'inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-semibold',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
