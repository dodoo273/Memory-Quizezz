import { redirect } from "next/navigation"

export default function JoinRoomRedirectPage({ params }: { params: { roomCode: string } }) {
  // Redirect to the main join page with the room code as a query parameter
  redirect(`/join?room=${params.roomCode}`)
}
