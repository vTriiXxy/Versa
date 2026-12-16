import {
  Download,
  FileImage,
  Files,
  FileText,
  Film,
  Image,
  QrCode,
} from 'lucide-react';
import type { ToolDefinition } from '../types/versa';

interface ToolIconProps {
  name: ToolDefinition['iconName'];
  className?: string;
}

export function ToolIcon({ name, className = 'w-5 h-5' }: ToolIconProps) {
  switch (name) {
    case 'download':
      return <Download className={className} />;
    case 'qr-code':
      return <QrCode className={className} />;
    case 'image':
      return <Image className={className} />;
    case 'file-image':
      return <FileImage className={className} />;
    case 'files':
      return <Files className={className} />;
    case 'file-text':
      return <FileText className={className} />;
    case 'film':
      return <Film className={className} />;
  }
}
