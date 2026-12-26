import type { ComponentType } from 'react';
import Svg, { Circle, Polyline } from 'react-native-svg';
import Activity from 'lucide-react-native/icons/activity';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import CircleIcon from 'lucide-react-native/icons/circle';
import CirclePlus from 'lucide-react-native/icons/circle-plus';
import CircleX from 'lucide-react-native/icons/circle-x';
import Clipboard from 'lucide-react-native/icons/clipboard';
import CloudOff from 'lucide-react-native/icons/cloud-off';
import Contrast from 'lucide-react-native/icons/contrast';
import Copy from 'lucide-react-native/icons/copy';
import Download from 'lucide-react-native/icons/download';
import Ellipsis from 'lucide-react-native/icons/ellipsis';
import ExternalLink from 'lucide-react-native/icons/external-link';
import Eye from 'lucide-react-native/icons/eye';
import EyeOff from 'lucide-react-native/icons/eye-off';
import Heart from 'lucide-react-native/icons/heart';
import Images from 'lucide-react-native/icons/images';
import KeyRound from 'lucide-react-native/icons/key-round';
import Layers from 'lucide-react-native/icons/layers';
import Link2 from 'lucide-react-native/icons/link-2';
import Maximize2 from 'lucide-react-native/icons/maximize-2';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Moon from 'lucide-react-native/icons/moon';
import Play from 'lucide-react-native/icons/play';
import Plus from 'lucide-react-native/icons/plus';
import RotateCw from 'lucide-react-native/icons/rotate-cw';
import ScanLine from 'lucide-react-native/icons/scan-line';
import Search from 'lucide-react-native/icons/search';
import Shuffle from 'lucide-react-native/icons/shuffle';
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal';
import SquarePen from 'lucide-react-native/icons/square-pen';
import Sun from 'lucide-react-native/icons/sun';
import Trash2 from 'lucide-react-native/icons/trash-2';
import Volume2 from 'lucide-react-native/icons/volume-2';
import VolumeX from 'lucide-react-native/icons/volume-x';
import X from 'lucide-react-native/icons/x';

export type IconName =
  | 'plus'
  | 'sliders'
  | 'download'
  | 'external'
  | 'link'
  | 'more'
  | 'heart'
  | 'comment'
  | 'expand'
  | 'shuffle'
  | 'search'
  | 'layers'
  | 'play'
  | 'copy-stack'
  | 'volume-on'
  | 'volume-off'
  | 'close'
  | 'close-circle'
  | 'check-circle'
  | 'circle-outline'
  | 'alert-circle'
  | 'chevron-left'
  | 'chevron-right'
  | 'plus-circle'
  | 'edit'
  | 'trash'
  | 'refresh'
  | 'scan-qr'
  | 'clipboard'
  | 'key'
  | 'eye'
  | 'eye-off'
  | 'activity'
  | 'sun'
  | 'moon'
  | 'contrast'
  | 'wifi-off'
  | 'gallery';

export interface IconProps {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}

type LucideComp = ComponentType<{
  size?: number | string;
  color?: string;
  fill?: string;
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
}>;

const LUCIDE_MAP: Record<
  Exclude<IconName, 'check-circle' | 'play'>,
  LucideComp
> = {
  plus: Plus,
  sliders: SlidersHorizontal,
  download: Download,
  external: ExternalLink,
  link: Link2,
  more: Ellipsis,
  heart: Heart,
  comment: MessageCircle,
  expand: Maximize2,
  shuffle: Shuffle,
  search: Search,
  layers: Layers,
  'copy-stack': Copy,
  'volume-on': Volume2,
  'volume-off': VolumeX,
  close: X,
  'close-circle': CircleX,
  'circle-outline': CircleIcon,
  'alert-circle': CircleAlert,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'plus-circle': CirclePlus,
  edit: SquarePen,
  trash: Trash2,
  refresh: RotateCw,
  'scan-qr': ScanLine,
  clipboard: Clipboard,
  key: KeyRound,
  eye: Eye,
  'eye-off': EyeOff,
  activity: Activity,
  sun: Sun,
  moon: Moon,
  contrast: Contrast,
  'wifi-off': CloudOff,
  gallery: Images,
};

/**
 * Official Lucide icon system (`lucide-react-native/icons/*` subpath imports for
 * zero-bloat Metro bundling), matching XBoard Web (`lucide-react`).
 * Bottom primary navigation tabs use Kubai Duotone (`DuotoneIcon.tsx`).
 */
export function Icon({ name, size = 20, color, strokeWidth }: IconProps) {
  const sw = strokeWidth ?? (size <= 14 ? 2.1 : size <= 18 ? 1.9 : 1.8);

  if (name === 'check-circle') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="12" r="10" fill={color} />
        <Polyline
          points="8.25 12.2 10.75 14.7 15.85 9.5"
          stroke="#FFFFFF"
          strokeWidth={2.25}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }

  if (name === 'play') {
    return <Play size={size} color={color} fill={color} strokeWidth={1.6} />;
  }

  const Comp = LUCIDE_MAP[name];
  return <Comp size={size} color={color} strokeWidth={sw} />;
}
