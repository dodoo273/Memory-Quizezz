import SelectQuizContent from "./SelectQuizContent"
import { Metadata } from "next"

export const metadata: Metadata = {
  title: "Select Quiz",
  description: "Browse and select from hundreds of educational and fun quizzes.",
}

// SSR: No pre-fetch — client handles fetching after auto-lang-sync
export default async function SelectQuizPage() {
  return (
    <>
      <SelectQuizContent />
    </>
  )
}