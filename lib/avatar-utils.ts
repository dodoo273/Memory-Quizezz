export const ALL_AVATARS = [
  "/ava1.webp", "/ava2.webp", "/ava3.webp", "/ava4.webp",
  "/ava5.webp", "/ava6.webp", "/ava7.webp", "/ava8.webp",
  "/ava9.webp", "/ava10.webp", "/ava11.webp", "/ava12.webp",
  "/ava13.webp", "/ava14.webp", "/ava15.webp", "/ava16.webp"
]

export function getRandomAvatar(): string {
  const index = Math.floor(Math.random() * ALL_AVATARS.length)
  return ALL_AVATARS[index]
}
