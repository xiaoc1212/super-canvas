import { Project } from './types';

export const INITIAL_DATA: Project[] = [
  {
    id: 'proj_1',
    name: '超级画板项目',
    icon: 'Gamepad2',
    groups: [
      {
        id: 'group_1',
        name: '默认分组',
        items: [
          { id: 'item_1', label: '项目说明', value: '欢迎使用超级画板！你可以通过托盘添加任意卡片到右侧画布。', type: 'text', x: 3050, y: 3050 }
        ]
      }
    ]
  }
];
