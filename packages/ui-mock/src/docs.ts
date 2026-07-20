export type DocEntry = {
  slug: string;
  title: string;
  section: string;
  children?: DocEntry[];
};

export const docsTree: DocEntry[] = [
  {
    slug: "overview",
    title: "产品概览",
    section: "入门",
  },
  {
    slug: "stream-event",
    title: "StreamEvent 协议",
    section: "SDK",
  },
  {
    slug: "ui-dsl",
    title: "UI DSL",
    section: "SDK",
  },
  {
    slug: "cli",
    title: "Developer CLI",
    section: "开发者",
  },
  {
    slug: "plugin",
    title: "Plugin 生命周期",
    section: "开发者",
  },
  {
    slug: "review-publish",
    title: "审核发布流程",
    section: "开发者",
  },
];
