import React from 'react';
import {
  Box,
  BoxSelect,
  Folder,
  FolderOpen,
  Gamepad2,
  Layers,
  type LucideProps,
} from 'lucide-react';

const PROJECT_ICONS: Record<string, React.ComponentType<LucideProps>> = {
  Box,
  BoxSelect,
  Folder,
  FolderOpen,
  Gamepad2,
  Layers,
};

interface IconProps extends LucideProps {
  name: string;
}

export const DynamicIcon: React.FC<IconProps> = ({ name, ...props }) => {
  const IconComponent = PROJECT_ICONS[name] ?? BoxSelect;

  return <IconComponent {...props} />;
};
