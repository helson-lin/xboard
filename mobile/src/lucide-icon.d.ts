import type { ComponentType } from 'react';

export interface LucideProps {
  size?: number | string;
  color?: string;
  fill?: string;
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
}

declare const LucideIcon: ComponentType<LucideProps>;
export default LucideIcon;
