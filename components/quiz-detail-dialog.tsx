"use client"

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { BookOpen, Star, Play, Languages, HelpCircle } from "lucide-react"

interface QuizDetailDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    quiz: {
        id: string
        title: string
        description?: string
        category?: string
        language?: string
        total_questions?: number
        questions?: any[]
        is_favorite?: boolean
        times_played?: number
    } | null
    onStart: () => void
}

export function QuizDetailDialog({ open, onOpenChange, quiz, onStart }: QuizDetailDialogProps) {
    if (!quiz) return null

    const totalQuestions = quiz.total_questions || quiz.questions?.length || 0
    const language = quiz.language || "Indonesia"
    const timesPlayed = quiz.times_played || 0
    const isFavorite = quiz.is_favorite || false

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="bg-gradient-to-br from-blue-500 to-purple-500 border-4 border-black shadow-2xl max-w-md [&>button:last-child]:hidden">
                <DialogHeader>
                    <div className="inline-block bg-white border-2 border-black rounded px-4 py-2 mb-3 mx-auto">
                        <DialogTitle className="text-black font-bold text-xl pixel-font">
                            QUIZ DETAILS
                        </DialogTitle>
                    </div>
                </DialogHeader>

                <div className="space-y-4">
                    {/* Title */}
                    <div className="text-center">
                        <h3 className="text-white text-2xl font-bold pixel-font break-words">
                            {quiz.title}
                        </h3>
                    </div>

                    {/* Description */}
                    {quiz.description && (
                        <div className="bg-black/20 border border-white/30 rounded-lg p-3">
                            <p className="text-white text-sm pixel-font-sm">
                                {quiz.description}
                            </p>
                        </div>
                    )}

                    {/* Stats Grid */}
                    <div className="grid grid-cols-2 gap-3">
                        {/* Total Questions */}
                        <div className="bg-white/10 border border-white/30 rounded-lg p-3 text-center">
                            <div className="flex items-center justify-center gap-2 mb-1">
                                <HelpCircle className="h-4 w-4 text-white" />
                                <span className="text-white/80 text-xs pixel-font-sm">QUESTIONS</span>
                            </div>
                            <p className="text-white text-xl font-bold pixel-font">{totalQuestions}</p>
                        </div>

                        {/* Language */}
                        <div className="bg-white/10 border border-white/30 rounded-lg p-3 text-center">
                            <div className="flex items-center justify-center gap-2 mb-1">
                                <Languages className="h-4 w-4 text-white" />
                                <span className="text-white/80 text-xs pixel-font-sm">LANGUAGE</span>
                            </div>
                            <p className="text-white text-xl font-bold pixel-font">{language}</p>
                        </div>

                        {/* Favorite Count */}
                        <div className="bg-white/10 border border-white/30 rounded-lg p-3 text-center">
                            <div className="flex items-center justify-center gap-2 mb-1">
                                <Star className="h-4 w-4 text-yellow-400" />
                                <span className="text-white/80 text-xs pixel-font-sm">FAVORITES</span>
                            </div>
                            <p className="text-white text-xl font-bold pixel-font">{isFavorite ? "★" : "☆"} 0</p>
                        </div>

                        {/* Times Played */}
                        <div className="bg-white/10 border border-white/30 rounded-lg p-3 text-center">
                            <div className="flex items-center justify-center gap-2 mb-1">
                                <Play className="h-4 w-4 text-white" />
                                <span className="text-white/80 text-xs pixel-font-sm">PLAYED</span>
                            </div>
                            <p className="text-white text-xl font-bold pixel-font">{timesPlayed}</p>
                        </div>
                    </div>

                    {/* Category Badge (optional) */}
                    {quiz.category && (
                        <div className="flex justify-center">
                            <Badge className="bg-white/20 border border-white/30 text-white pixel-font-sm">
                                {quiz.category}
                            </Badge>
                        </div>
                    )}
                </div>

                <DialogFooter className="flex flex-col sm:flex-row gap-3 mt-4">
                    <Button
                        onClick={() => onOpenChange(false)}
                        className="bg-gray-500 hover:bg-gray-600 border-2 border-black rounded-lg text-white font-bold pixel-font-sm py-2 px-6"
                    >
                        CLOSE
                    </Button>
                    <Button
                        onClick={onStart}
                        className="bg-green-500 hover:bg-green-600 border-2 border-black rounded-lg text-white font-bold pixel-font-sm py-2 px-6"
                    >
                        START QUIZ
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}