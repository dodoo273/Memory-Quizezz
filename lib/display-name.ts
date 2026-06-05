export interface ProfileLike {
  nickname?: string | null
  fullname?: string | null
  full_name?: string | null
  name?: string | null
  username?: string | null
  email?: string | null
}

export function getDisplayName(profile?: ProfileLike): string {
  if (!profile) return 'player'

  const fullname = profile.fullname?.trim() || profile.full_name?.trim() || profile.name?.trim()
  if (fullname) return fullname

  const nickname = profile.nickname?.trim()
  if (nickname) return nickname

  let username = profile.username?.trim() || ''
  const email = profile.email?.trim()?.toLowerCase() || ''

  // Do not use Gmail-derived local part as display name. If email is Gmail
  // and username equals the local-part of that Gmail address, avoid using it.
  if (email.endsWith('@gmail.com') && username && username === email.split('@')[0]) {
    username = ''
  }

  return username || 'player'
}

export default getDisplayName
