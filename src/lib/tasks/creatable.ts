/** Work item types that can be created from the Create menu (sub-tasks are added from their parent). */
export const CREATABLE_TYPES = ['story', 'bug', 'spike', 'epic'] as const;
export type CreatableType = (typeof CREATABLE_TYPES)[number];
