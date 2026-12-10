import type { MessageKey } from "@/lib/i18n/messages";

export const profileAvatars = [
  { id: "fox", icon: "🦊", label: "avatarFox" },
  { id: "frog", icon: "🐸", label: "avatarFrog" },
  { id: "cat", icon: "😺", label: "avatarCat" },
  { id: "robot", icon: "🤖", label: "avatarRobot" },
  { id: "ghost", icon: "👻", label: "avatarGhost" },
  { id: "alien", icon: "👽", label: "avatarAlien" },
  { id: "panda", icon: "🐼", label: "avatarPanda" },
  { id: "owl", icon: "🦉", label: "avatarOwl" },
] as const satisfies readonly { id: string; icon: string; label: MessageKey }[];

export function profileAvatar(value: unknown) {
  return profileAvatars.find(({ id }) => id === value);
}
