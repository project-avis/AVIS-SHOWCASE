import type { ReactNode } from 'react';
import styles from '../styles/GlobalPlayer.module.css';

type PlayerActionButtonProps = {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  persistent?: boolean;
  active?: boolean;
  disabled?: boolean;
};

export function PlayerActionButton({ icon, label, onClick, persistent = false, active = false, disabled = false }: PlayerActionButtonProps) {
  return (
    <button
      className={`${styles.modeButton}${persistent && active ? ` ${styles.modeButtonPersistentActive}` : ''}`}
      type="button"
      aria-label={label}
      aria-pressed={persistent ? active : undefined}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
    </button>
  );
}
