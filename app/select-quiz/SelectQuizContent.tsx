"use client"

import { useState, useMemo, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useQuizzesPaginated } from "@/hooks/use-quiz"
import { Quiz } from "@/lib/supabase"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/layout/page-corner-logos"
import { PixelBackgroundElements } from "@/components/layout/pixel-background-elements"
import { categories, getCategoryColor } from "./components/categories"
import { QuizFilterBar } from "./components/quiz-filter-bar"
import { QuizCard, QuizCardSkeleton } from "./components/quiz-card"
import { QuizDetailDialog } from "./components/quiz-detail-dialog"
import { QuizPagination } from "./components/pagination"
import { EmptyState } from "./components/empty-state"

interface SelectQuizContentProps {
  initialQuizzes?: Quiz[]
  initialTotalCount?: number
  initialTotalPages?: number
}

export default function SelectQuizContent({
  initialQuizzes = [],
  initialTotalCount = 0,
  initialTotalPages = 1
}: SelectQuizContentProps) {
  const router = useRouter()
  const [searchInput, setSearchInput] = useState("")
  const [searchTerm, setSearchTerm] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [currentPage, setCurrentPage] = useState(1)
  const [itemsPerPage, setItemsPerPage] = useState(10)

  useEffect(() => {
    const updateItemsPerPage = () => {
      const width = window.innerWidth
      if (width >= 1280) setItemsPerPage(10)
      else if (width >= 1024) setItemsPerPage(8)
      else if (width >= 768) setItemsPerPage(9)
      else if (width >= 640) setItemsPerPage(6)
      else setItemsPerPage(4)
    }
    updateItemsPerPage()
    window.addEventListener('resize', updateItemsPerPage)
    return () => window.removeEventListener('resize', updateItemsPerPage)
  }, [])

  const [activeTab, setActiveTab] = useState<"quiz" | "my-quiz" | "favorite">("quiz")
  const [selectedQuiz, setSelectedQuiz] = useState<any>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const {
    quizzes: paginatedQuizzes,
    totalPages: paginatedTotalPages,
    loading,
  } = useQuizzesPaginated({
    page: currentPage,
    limit: itemsPerPage,
    category: categoryFilter !== 'all' ? categoryFilter : undefined,
    searchQuery: searchTerm || undefined,
  })

  const currentQuizzes = (currentPage === 1 && searchTerm === "" && categoryFilter === "all" && paginatedQuizzes.length === 0)
    ? initialQuizzes
    : paginatedQuizzes

  const getCategoryIcon = (category: string) => {
    const categoryLower = category?.toLowerCase() || 'general'
    const categoryData = categories.find(cat => cat.value === categoryLower)
    return categoryData?.icon || categories[1].icon
  }

  const getQuizBackgroundImage = (quiz: any) => {
    const categoryLower = quiz?.category?.toLowerCase() || 'general'
    const cat = categories.find(c => c.value === categoryLower)
    return cat?.bgImage || categories[0].bgImage
  }

  const handleSearch = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      setSearchTerm(searchInput)
      setCurrentPage(1)
    }
  }

  const handleQuizClick = (quiz: any) => {
    setSelectedQuiz(quiz)
    setDialogOpen(true)
  }

  const handleStartQuiz = () => {
    if (selectedQuiz) {
      localStorage.setItem("selectedQuizId", selectedQuiz.id)
      setDialogOpen(false)
      router.push("/quiz-settings")
    }
  }

  const handleTryOutQuiz = () => {
    if (selectedQuiz) {
      localStorage.setItem("selectedQuizId", selectedQuiz.id)
      setDialogOpen(false)
      router.push("/quiz-settings?mode=tryout")
    }
  }

  const resetFilters = () => {
    setSearchInput("")
    setSearchTerm("")
    setCategoryFilter("all")
    setCurrentPage(1)
  }

  return (
    <div className="min-h-screen relative overflow-x-hidden overflow-y-auto" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
      <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
      <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>

      <PageCornerLogos zIndex="z-30" />

      <div className={`relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6 pb-4 sm:pb-8 ${pageCornerLogoContentPadding}`}>
        <div className="mt-2 sm:mt-1 md:mt-2 lg:mt-3 min-w-0">
          <div className="flex flex-col gap-4 sm:gap-5 md:gap-6">
            <QuizFilterBar
              searchInput={searchInput}
              onSearchInputChange={setSearchInput}
              onSearch={handleSearch}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              categoryFilter={categoryFilter}
              onCategoryChange={(cat) => { setCategoryFilter(cat); setCurrentPage(1) }}
              languageFilter="all"
              onLanguageChange={() => {}}
              availableLanguages={[]}
              getCategoryIcon={getCategoryIcon}
            />

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3">
                {[...Array(itemsPerPage)].map((_, i) => (
                  <QuizCardSkeleton key={i} />
                ))}
              </div>
            ) : currentQuizzes.length === 0 ? (
              <EmptyState onResetFilters={resetFilters} />
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3">
                  {currentQuizzes.map((quiz) => (
                    <QuizCard
                      key={quiz.id}
                      quiz={quiz}
                      isFavorite={false}
                      onToggleFavorite={() => {}}
                      onQuizClick={handleQuizClick}
                      getCategoryColor={getCategoryColor}
                      getQuizBackgroundImage={getQuizBackgroundImage}
                    />
                  ))}
                </div>

                <QuizPagination
                  currentPage={currentPage}
                  totalPages={paginatedTotalPages || initialTotalPages}
                  onPageChange={setCurrentPage}
                />
              </>
            )}
          </div>
        </div>
      </div>

      <QuizDetailDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        quiz={selectedQuiz}
        onStart={handleStartQuiz}
        onTryOut={handleTryOutQuiz}
        getCategoryColor={getCategoryColor}
        favoriteCount={0}
        isLoading={false}
      />
    </div>
  )
}
