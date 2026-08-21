"use client"

import { useState, useMemo, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Search, Check, ChevronUp, ChevronDown, Heart, User,
  Clock, Book, BookOpen, Beaker, Calculator, Globe, Languages,
  Laptop, Dumbbell, Film, Briefcase,
  Loader2, Users, RefreshCw, Ghost, Play, HelpCircle, Star, X, Gamepad2
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuizzes, useQuizzesPaginated, preloadCategoryImages } from "@/hooks/use-quiz"
import { useDirectionalIcon } from "@/hooks/use-directional-icon"
import languagesData from "@/data/languages.json"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useTranslation } from "react-i18next"
import { supabase, quizApi, Quiz } from "@/lib/supabase"
import { CachedImage } from "@/components/layout/cached-image"
import { BackButton } from "@/components/layout/back-button"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/layout/page-corner-logos"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { Separator } from "@/components/ui/separator"

// Categories and background images mapping
const categories = [
  {
    value: "all",
    labelKey: "selectQuiz.allCategories",
    icon: <Book className="h-4 w-4 text-blue-500" />,
    bgImage: "https://images.unsplash.com/photo-1481627834876-b7833e8f5570?w=800&h=600&fit=crop&crop=entropy&auto=format&q=80",
  },
  {
    value: "general",
    labelKey: "selectQuiz.categories.general",
    icon: <BookOpen className="h-4 w-4" />,
    bgImage: "https://images.unsplash.com/photo-1707926310424-f7b837508c40?q=80&w=1632&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  },
  {
    value: "science",
    labelKey: "selectQuiz.categories.science",
    icon: <Beaker className="h-4 w-4 text-green-500" />,
    bgImage: "https://images.unsplash.com/photo-1532094349884-543bc11b234d?q=80&w=2070&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  },
  {
    value: "math",
    labelKey: "selectQuiz.categories.mathematics",
    icon: <Calculator className="h-4 w-4 text-red-500" />,
    bgImage: "https://images.unsplash.com/photo-1636466497217-26a8cbeaf0aa?q=80&w=1074&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  },
  {
    value: "history",
    labelKey: "selectQuiz.categories.history",
    icon: <Clock className="h-4 w-4 text-yellow-500" />,
    bgImage: "https://images.unsplash.com/photo-1461360370896-922624d12aa1?w=800&h=600&fit=crop&crop=entropy&auto=format&q=80",
  },
  {
    value: "geography",
    labelKey: "selectQuiz.categories.geography",
    icon: <Globe className="h-4 w-4 text-teal-500" />,
    bgImage: "https://images.unsplash.com/photo-1592252032050-34897f779223?q=80&w=764&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  },
  {
    value: "language",
    labelKey: "selectQuiz.categories.language",
    icon: <Languages className="h-4 w-4 text-purple-500" />,
    bgImage: "https://images.unsplash.com/photo-1620969427101-7a2bb6d83273?q=80&w=1171&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  },
  {
    value: "technology",
    labelKey: "selectQuiz.categories.technology",
    icon: <Laptop className="h-4 w-4 text-blue-500" />,
    bgImage: "https://plus.unsplash.com/premium_photo-1661963874418-df1110ee39c1?q=80&w=1086&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  },
  {
    value: "sports",
    labelKey: "selectQuiz.categories.sports",
    icon: <Dumbbell className="h-4 w-4 text-orange-500" />,
    bgImage: "https://images.unsplash.com/photo-1556817411-31ae72fa3ea0?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  },
  {
    value: "entertainment",
    labelKey: "selectQuiz.categories.entertainment",
    icon: <Film className="h-4 w-4 text-pink-500" />,
    bgImage: "https://images.unsplash.com/photo-1470020618177-f49a96241ae7?q=80&w=688&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  },
  {
    value: "business",
    labelKey: "selectQuiz.categories.business",
    icon: <Briefcase className="h-4 w-4 text-indigo-500" />,
    bgImage: "https://images.unsplash.com/photo-1507679799987-c73779587ccf?w=800&h=600&fit=crop&crop=entropy&auto=format&q=80",
  },
];

interface SelectQuizContentProps {
  initialQuizzes?: Quiz[]
  initialTotalCount?: number
  initialTotalPages?: number
}

// Fungsi translateCategory yang bisa digunakan di seluruh komponen
const translateCategoryFn = (category: string | undefined, t: any) => {
  if (!category) return t('selectQuiz.categories.general')
  const categoryLower = category.toLowerCase()
  const categoryMap: { [key: string]: string } = {
    'general': 'general', 'science': 'science', 'mathematics': 'mathematics', 'math': 'mathematics',
    'history': 'history', 'geography': 'geography', 'language': 'language', 'technology': 'technology',
    'sports': 'sports', 'entertainment': 'entertainment', 'business': 'business'
  }
  const mappedCategory = categoryMap[categoryLower] || 'general'
  return t(`selectQuiz.categories.${mappedCategory}`)
}

export default function SelectQuizContent({
  initialQuizzes = [],
  initialTotalCount = 0,
  initialTotalPages = 1
}: SelectQuizContentProps) {
  const router = useRouter()
  const { t, i18n } = useTranslation()
  const ChevronLeftIcon = useDirectionalIcon('chevron', 'left')
  const ChevronRightIcon = useDirectionalIcon('chevron', 'right')
  const [searchInput, setSearchInput] = useState("")
  const [searchTerm, setSearchTerm] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [isSelectAllExpanded, setIsSelectAllExpanded] = useState(false)
  const [isLangExpanded, setIsLangExpanded] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)
  const [itemsPerPage, setItemsPerPage] = useState(10)

  useEffect(() => {
    const updateItemsPerPage = () => {
      const width = window.innerWidth
      if (width >= 1280) setItemsPerPage(10) // xl: 5 cols × 2 rows
      else if (width >= 1024) setItemsPerPage(8) // lg: 4 cols × 2 rows
      else if (width >= 768) setItemsPerPage(9) // md: 3 cols × 3 rows
      else if (width >= 640) setItemsPerPage(6) // sm: 2 cols × 3 rows
      else setItemsPerPage(4) // mobile: 1 col × 4 rows
    }
    updateItemsPerPage()
    window.addEventListener('resize', updateItemsPerPage)
    return () => window.removeEventListener('resize', updateItemsPerPage)
  }, [])

  const [favoriteQuizIds, setFavoriteQuizIds] = useState<string[]>([])
  const [activeTab, setActiveTab] = useState<"quiz" | "my-quiz" | "favorite">("quiz")
  const [currentUserProfileId, setCurrentUserProfileId] = useState<string | null>(null)
  const [myQuizzes, setMyQuizzes] = useState<any[]>([])
  const [loadingMyQuizzes, setLoadingMyQuizzes] = useState(false)
  const [dialogLoading, setDialogLoading] = useState(false)

  // Dialog states
  const [selectedQuiz, setSelectedQuiz] = useState<any>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  // List of available quiz languages from data file
  const availableLanguages = useMemo(() => {
    const usedLanguageCodes = ['ar', 'en', 'id']; // Only use these languages
    return languagesData
      .filter((lang: any) => usedLanguageCodes.includes(lang.iso_639_1))
      .map((lang: any) => ({
        key: lang.iso_639_1,
        name: lang.name,
        name_local: lang.name_local || lang.name,
        primaryCountry: lang.primaryCountry
      }))
  }, [])

  // ═══════════════════════════════════════════════════════════════════
  // FILTER BAHASA: Hitung nilai awal secara sinkron dari i18n.language
  // agar useQuizzesPaginated mendapat filter yang benar sejak render pertama
  // ═══════════════════════════════════════════════════════════════════
  const resolveLanguageFilter = (lang: string | undefined): string => {
    const activeLang = lang?.split('-')[0]?.toLowerCase()
    if (!activeLang) return 'all'
    const matched = availableLanguages.find((l: any) => l.key.toLowerCase() === activeLang)
    return matched ? matched.key : 'all'
  }

  const [languageFilter, setLanguageFilter] = useState<string>(() => resolveLanguageFilter(i18n.language))

  // Sinkronisasi filter bahasa saat i18n.language berubah (misal: user ganti bahasa)
  const prevLangRef = useRef(i18n.language?.split('-')[0]?.toLowerCase() || '')

  useEffect(() => {
    const activeLang = i18n.language?.split('-')[0]?.toLowerCase()
    if (!activeLang || activeLang === prevLangRef.current) return

    prevLangRef.current = activeLang
    setLanguageFilter(resolveLanguageFilter(i18n.language))
  }, [i18n.language, availableLanguages])

  // Fetch quizzes dengan server-side pagination
  const {
    quizzes: paginatedQuizzes,
    totalPages: paginatedTotalPages,
    loading: paginatedLoading,
  } = useQuizzesPaginated({
    page: currentPage,
    limit: itemsPerPage,
    category: categoryFilter !== 'all' ? categoryFilter : undefined,
    searchQuery: searchTerm || undefined,
    language: languageFilter !== 'all' ? languageFilter : undefined,
    enabled: activeTab === "quiz"
  })

  // Gunakan initialQuizzes hanya saat tidak ada filter aktif dan belum ada hasil paginated
  const displayPaginatedQuizzes = (currentPage === 1 && searchTerm === "" && categoryFilter === "all" && languageFilter === "all" && paginatedQuizzes.length === 0)
    ? initialQuizzes
    : paginatedQuizzes

  // Hanya fetch semua quiz saat tab "favorite" aktif untuk hemat bandwidth
  const { quizzes: allQuizzes, loading: allQuizzesLoading } = useQuizzes({
    enabled: activeTab === "favorite"
  })

  const getCategoryBgImage = (category: string) => {
    const categoryLower = category?.toLowerCase() || 'general';
    const categoryData = categories.find(cat => cat.value === categoryLower);
    return categoryData?.bgImage || categories[0].bgImage;
  };

  const getCategoryIcon = (category: string) => {
    const categoryLower = category?.toLowerCase() || 'general';
    const categoryData = categories.find(cat => cat.value === categoryLower);
    return categoryData?.icon || categories[1].icon;
  };

  const getCategoryColor = (category: string | undefined): string => {
    if (!category) return 'bg-blue-500';
    const categoryLower = category.toLowerCase();
    switch (categoryLower) {
      case 'general': return 'bg-blue-500';
      case 'science': return 'bg-green-500';
      case 'mathematics': case 'math': return 'bg-red-500';
      case 'history': return 'bg-yellow-500';
      case 'geography': return 'bg-teal-500';
      case 'language': return 'bg-purple-500';
      case 'technology': return 'bg-blue-500';
      case 'sports': return 'bg-orange-500';
      case 'entertainment': return 'bg-pink-500';
      case 'business': return 'bg-indigo-500';
      default: return 'bg-gray-500';
    }
  };

  const [totalFavorites, setTotalFavorites] = useState<Record<string, number>>({})

  const fetchTotalFavorites = async (quizId: string) => {
    console.log('🔍 Fetching favorites for quiz:', quizId)
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('favorite_quiz')
        .filter('favorite_quiz->favorites', 'cs', `["${quizId}"]`)

      if (error) {
        console.error('❌ Error:', error)
        return
      }

      console.log(`📊 Jumlah profil yang memfavoritkan quiz ini: ${data?.length || 0}`)
      setTotalFavorites(prev => ({ ...prev, [quizId]: data?.length || 0 }))
    } catch (err) {
      console.error('❌ Error in fetchTotalFavorites:', err)
    }
  }

  const getQuizBackgroundImage = (quiz: any): string => {
    if (!quiz) return getCategoryBgImage('general');
    const img = quiz.image_url || quiz.imageUrl || quiz.cover_image || quiz.coverImage ||
      quiz.banner_image || quiz.bannerImage || quiz.thumbnail || quiz.thumbnailUrl ||
      quiz.metadata?.image_url || quiz.metadata?.cover_image;
    return img || getCategoryBgImage(quiz.category || 'General');
  };

  const normalizeCategory = (category: string | undefined | null): string => {
    if (!category) return 'General'
    const categoryLower = category.toLowerCase().trim()
    const categoryMap: { [key: string]: string } = {
      'general': 'General', 'science': 'Science', 'mathematics': 'Mathematics', 'math': 'Mathematics',
      'history': 'History', 'geography': 'Geography', 'language': 'Language', 'technology': 'Technology',
      'sports': 'Sports', 'entertainment': 'Entertainment', 'business': 'Business'
    }
    return categoryMap[categoryLower] || 'General'
  }

  const translateCategory = (category: string | undefined) => {
    return translateCategoryFn(category, t)
  }

  const executeSearch = () => setSearchTerm(searchInput)
  const handleSearch = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") executeSearch() }

  useEffect(() => {
    const categoryImageUrls = categories.map(cat => cat.bgImage).filter((url): url is string => !!url)
    preloadCategoryImages(categoryImageUrls)
  }, [])

  useEffect(() => {
    let isMounted = true
    const fetchUserProfileAndFavorites = async (providedUserId?: string | null) => {
      try {
        const targetUserId = providedUserId ?? (await supabase.auth.getUser()).data.user?.id
        if (!targetUserId) {
          if (isMounted) { setFavoriteQuizIds([]); setCurrentUserProfileId(null); }
          return
        }
        const { data, error } = await supabase.from("profiles").select("id, favorite_quiz").eq("auth_user_id", targetUserId).single()
        if (error) throw error
        const favorites = Array.isArray(data?.favorite_quiz?.favorites) ? data.favorite_quiz.favorites : []
        if (isMounted) { setCurrentUserProfileId(data?.id || null); setFavoriteQuizIds(favorites); }
      } catch (err) { console.error("Error fetching user profile:", err) }
    }
    fetchUserProfileAndFavorites()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event: any, session: any) => {
      fetchUserProfileAndFavorites(session?.user?.id ?? null)
    })
    return () => { isMounted = false; subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (!currentUserProfileId) { setMyQuizzes([]); return }
    const fetchMyQuizzes = async () => {
      try {
        setLoadingMyQuizzes(true)
        const userQuizzes = await quizApi.getQuizzesByCreator(currentUserProfileId!)
        setMyQuizzes(userQuizzes)
      } catch (err) { console.error("Error fetching my quizzes:", err) }
      finally { setLoadingMyQuizzes(false) }
    }
    fetchMyQuizzes()
  }, [currentUserProfileId])

  const filteredQuizzesForClientPagination = useMemo(() => {
    let tabFilteredQuizzes: any[] = []
    if (activeTab === "my-quiz") tabFilteredQuizzes = myQuizzes
    else if (activeTab === "favorite") {
      const favorites = [...allQuizzes, ...myQuizzes].filter(quiz => favoriteQuizIds.includes(quiz.id))
      tabFilteredQuizzes = favorites.filter((quiz, index, self) => index === self.findIndex((q) => q.id === quiz.id))
    } else return []

    return tabFilteredQuizzes.filter((quiz) => {
      const matchesSearch = searchTerm === "" || quiz.title.toLowerCase().includes(searchTerm.toLowerCase())
      let matchesCategory = true
      if (categoryFilter !== "all") {
        matchesCategory = normalizeCategory(quiz.category) === normalizeCategory(categoryFilter)
      }
      let matchesLanguage = true
      if (languageFilter !== "all") {
        const quizLang = (quiz.language || "").toLowerCase()
        const filterLang = languageFilter.toLowerCase()
        matchesLanguage = quizLang === filterLang ||
          quizLang.startsWith(filterLang) ||
          filterLang.startsWith(quizLang)
      }
      return matchesSearch && matchesCategory && matchesLanguage
    })
  }, [allQuizzes, myQuizzes, searchTerm, categoryFilter, languageFilter, activeTab, favoriteQuizIds])

  const isServerPaginated = activeTab === "quiz"
  const totalPages = isServerPaginated ? paginatedTotalPages : Math.ceil(filteredQuizzesForClientPagination.length / itemsPerPage)

  const currentQuizzes = useMemo(() => {
    if (isServerPaginated) {
      return displayPaginatedQuizzes
    }
    const startIndex = (currentPage - 1) * itemsPerPage
    return filteredQuizzesForClientPagination.slice(startIndex, startIndex + itemsPerPage)
  }, [isServerPaginated, displayPaginatedQuizzes, filteredQuizzesForClientPagination, currentPage])

  const loading = isServerPaginated ? paginatedLoading : (activeTab === "my-quiz" ? loadingMyQuizzes : allQuizzesLoading)

  useEffect(() => { setCurrentPage(1) }, [searchTerm, categoryFilter, languageFilter, activeTab])

  const generatePageNumbers = () => {
    const pages = []
    const maxVisiblePages = 5
    if (totalPages <= maxVisiblePages) { for (let i = 1; i <= totalPages; i++) pages.push(i) }
    else {
      pages.push(1)
      if (currentPage > 3) pages.push('...')
      const start = Math.max(2, currentPage - 1), end = Math.min(totalPages - 1, currentPage + 1)
      for (let i = start; i <= end; i++) if (!pages.includes(i)) pages.push(i)
      if (currentPage < totalPages - 2) pages.push('...')
      if (totalPages > 1) pages.push(totalPages)
    }
    return pages
  }

  const handlePreviousPage = () => setCurrentPage(prev => Math.max(prev - 1, 1))
  const handleNextPage = () => setCurrentPage(prev => Math.min(prev + 1, totalPages))
  const handlePageClick = (pageNumber: number) => setCurrentPage(pageNumber)

  const handleQuizClick = async (quiz: any) => {
    console.log('🖱️ Quiz clicked:', quiz.id)

    // Set loading state BEFORE opening dialog
    setDialogLoading(true)
    setSelectedQuiz(quiz)
    setDialogOpen(true)

    // Fetch favorites count while loading
    await fetchTotalFavorites(quiz.id)

    // Turn off loading after fetch complete
    setDialogLoading(false)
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

  const toggleFavorite = async (quizId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!currentUserProfileId) return
    const isFavorite = favoriteQuizIds.includes(quizId)
    const updatedFavorites = isFavorite ? favoriteQuizIds.filter(id => id !== quizId) : [...favoriteQuizIds, quizId]
    const { error } = await supabase.from("profiles").update({ favorite_quiz: { favorites: updatedFavorites } }).eq("id", currentUserProfileId)
    if (!error) setFavoriteQuizIds(updatedFavorites)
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
            {/* Search and Filter Section */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap items-stretch lg:items-center gap-3 lg:gap-4">
              
              {/* Search Input - Order 1 */}
              <div className="relative flex-1 min-w-[200px] order-1">
                <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
                <Input
                  placeholder={t("selectQuiz.searchPlaceholder")}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={handleSearch}
                  className="h-10 sm:h-11 w-full min-w-0 rounded-none border-2 border-black bg-white ps-11 pe-4 text-sm font-bold text-black shadow-lg placeholder:pixel-font placeholder:text-[9px] placeholder:text-gray-500 focus:border-blue-600 sm:placeholder:text-[10px] pixel-font"
                />
              </div>

              {/* Tab Buttons - Order 2 mobile, Order 4 desktop */}
              <div className="grid grid-cols-2 sm:flex gap-2 shrink-0 order-2 lg:order-4 w-full sm:w-auto">
                <TabButton
                  active={activeTab === "my-quiz"}
                  onClick={() => setActiveTab(activeTab === "my-quiz" ? "quiz" : "my-quiz")}
                  icon={<User className="h-4 w-4 shrink-0" />}
                  label={t("selectQuiz.tabs.myQuiz")}
                />
                <TabButton
                  active={activeTab === "favorite"}
                  onClick={() => setActiveTab(activeTab === "favorite" ? "quiz" : "favorite")}
                  icon={
                    <Heart
                      className="h-4 w-4 shrink-0 text-pink-500"
                      fill={activeTab === "favorite" ? "currentColor" : "none"}
                    />
                  }
                  label={t("selectQuiz.tabs.favorite")}
                />
              </div>

              {/* Category Filter Dropdown - Order 3 mobile, Order 2 desktop */}
              <div className="relative w-full sm:w-44 md:w-48 shrink-0 order-3 lg:order-2">
                <Button
                  type="button"
                  onClick={() => { setIsSelectAllExpanded(!isSelectAllExpanded); setIsLangExpanded(false) }}
                  className="flex h-10 sm:h-11 w-full items-center justify-between gap-2 rounded-none border-2 border-black bg-white px-3 text-black shadow-lg hover:bg-gray-100"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center [&_svg]:h-4 [&_svg]:w-4">
                      {getCategoryIcon(categoryFilter)}
                    </span>
                    <span className="truncate text-start text-[9px] font-bold leading-tight pixel-font sm:text-[10px]">
                      {categoryFilter === "all" ? t("selectQuiz.allCategories") : translateCategory(categoryFilter)}
                    </span>
                  </div>
                  {isSelectAllExpanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0" />
                  )}
                </Button>
                {isSelectAllExpanded && (
                  <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-[min(50vh,280px)] overflow-y-auto border-2 border-black bg-white shadow-lg">
                    {[...categories]
                      .sort((a, b) => {
                        if (a.value === "all") return -1;
                        if (b.value === "all") return 1;
                        return String(t(a.labelKey)).localeCompare(String(t(b.labelKey)));
                      })
                      .map((cat) => (
                      <button
                        key={cat.value}
                        type="button"
                        onClick={() => {
                          setCategoryFilter(cat.value)
                          setIsSelectAllExpanded(false)
                        }}
                        className={`flex h-10 sm:h-11 w-full items-center justify-between px-3 text-start text-[9px] font-bold pixel-font hover:bg-gray-200 sm:text-[10px] ${categoryFilter === cat.value ? "bg-gray-200" : ""}`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center [&_svg]:h-4 [&_svg]:w-4">
                            {cat.icon}
                          </span>
                          <span className="truncate">{t(cat.labelKey)}</span>
                        </div>
                        {categoryFilter === cat.value && <Check className="h-4 w-4 shrink-0 text-green-600" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Language Filter Dropdown - Order 4 mobile, Order 3 desktop */}
              <div className="relative w-full sm:w-44 md:w-48 shrink-0 order-4 lg:order-3">
                <Button
                  type="button"
                  onClick={() => { setIsLangExpanded(!isLangExpanded); setIsSelectAllExpanded(false) }}
                  className="flex h-10 sm:h-11 w-full items-center justify-between gap-2 rounded-none border-2 border-black bg-white px-3 text-black shadow-lg hover:bg-gray-100"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center [&_svg]:h-4 [&_svg]:w-4">
                      <Globe className="h-4 w-4 text-teal-500" />
                    </span>
                    <span className="truncate text-start text-[9px] font-bold leading-tight pixel-font sm:text-[10px] uppercase">
                      {languageFilter === "all" ? t("selectQuiz.allLanguages") : t("languages." + languageFilter)}
                    </span>
                  </div>
                  {isLangExpanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0" />
                  )}
                </Button>
                {isLangExpanded && (
                  <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-[min(50vh,280px)] overflow-y-auto border-2 border-black bg-white shadow-lg">
                    {/* All Languages option */}
                    <button
                      type="button"
                      onClick={() => { setLanguageFilter('all'); setIsLangExpanded(false) }}
                      className={`flex h-10 sm:h-11 w-full items-center justify-between px-3 text-start text-[9px] font-bold pixel-font hover:bg-gray-200 sm:text-[10px] ${languageFilter === 'all' ? 'bg-gray-200' : ''}`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center [&_svg]:h-4 [&_svg]:w-4">
                          <Globe className="h-4 w-4 text-teal-500" />
                        </span>
                        <span className="truncate uppercase">{t('selectQuiz.allLanguages')}</span>
                      </div>
                      {languageFilter === 'all' && <Check className="h-4 w-4 shrink-0 text-green-600" />}
                    </button>
                    {/* Language list */}
                    {availableLanguages.map((lang) => {
                      const isSelected = languageFilter === lang.key
                      return (
                        <button
                          key={lang.key}
                          type="button"
                          onClick={() => { setLanguageFilter(lang.key); setIsLangExpanded(false) }}
                          className={`flex h-10 sm:h-11 w-full items-center justify-between px-3 text-start text-[9px] font-bold pixel-font hover:bg-gray-200 sm:text-[10px] ${isSelected ? 'bg-gray-200' : ''}`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center font-black text-[12px]">
                              {lang.primaryCountry}
                            </span>
                            <span className="truncate uppercase">{t('languages.' + lang.key)}</span>
                          </div>
                          {isSelected && <Check className="h-4 w-4 shrink-0 text-green-600" />}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Quiz Grid or Empty State */}
            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3">
                {[...Array(itemsPerPage)].map((_, i) => (
                  <QuizCardSkeleton key={i} />
                ))}
              </div>
            ) : currentQuizzes.length === 0 ? (
              <div className="py-16 sm:py-20 md:py-24 px-4 text-center">
                <div className="flex flex-col items-center">
                  <div className="relative mb-12 sm:mb-14">
                    <div className="absolute inset-0 bg-cyan-400/10 blur-3xl rounded-full scale-150 animate-pulse"></div>
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="absolute -translate-x-20 -translate-y-8 -rotate-12 w-16 h-24 border-2 border-dashed border-cyan-500/20 rounded-lg bg-cyan-500/5 animate-float shadow-inner"></div>
                      <div className="absolute translate-x-16 -translate-y-16 rotate-12 w-14 h-20 border-2 border-dashed border-blue-500/20 rounded-lg bg-blue-500/5 animate-float-delayed shadow-inner"></div>
                      <div className="absolute -translate-x-16 translate-y-12 rotate-[-45deg] w-12 h-18 border-2 border-dashed border-indigo-500/20 rounded-lg bg-indigo-500/5 animate-float shadow-inner"></div>
                      <div className="absolute translate-x-20 translate-y-10 rotate-[15deg] w-16 h-24 border-2 border-dashed border-cyan-500/20 rounded-lg bg-cyan-500/5 animate-float-delayed shadow-inner"></div>
                    </div>
                    <div className="relative w-32 h-32 sm:w-40 sm:h-40 flex items-center justify-center">
                      <div className="absolute inset-2 border-2 border-dashed border-cyan-500/30 rounded-full animate-spin-slow"></div>
                      <div className="absolute inset-8 border-2 border-dashed border-blue-500/20 rounded-full animate-spin-reverse-slow"></div>
                      <div className="relative bg-black/60 backdrop-blur-xl rounded-full w-24 h-24 sm:w-28 sm:h-28 border-4 border-black flex items-center justify-center shadow-[0_0_50px_rgba(34,211,238,0.3)] animate-float-slow outline outline-2 outline-cyan-500/40">
                        <Ghost className="h-12 w-12 sm:h-14 sm:w-14 text-cyan-400 drop-shadow-[0_0_12px_rgba(34,211,238,0.9)]" />
                        <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-4 h-4 bg-cyan-400 rotate-45 animate-bounce opacity-50"></div>
                        <div className="absolute top-1/4 -right-1.5 w-2 h-2 bg-blue-400 animate-float-delayed opacity-70"></div>
                        <div className="absolute bottom-1/4 -left-1.5 w-3 h-3 bg-indigo-400 animate-float opacity-60"></div>
                      </div>
                      <div className="absolute top-2 -right-1 w-8 h-8 sm:w-10 sm:h-10 bg-red-600 border-4 border-black text-white rounded-lg flex items-center justify-center font-black text-base sm:text-lg shadow-[6px_6px_0px_rgba(0,0,0,1)] animate-pulse rotate-12">
                        ?
                      </div>
                    </div>
                  </div>
                  <div className="px-4">
                    <h3 className="text-lg sm:text-xl md:text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-400 mb-6 sm:mb-8 tracking-normal uppercase pixel-font">
                      {t('selectQuiz.emptyState.title')}
                    </h3>
                  </div>
                  <Button
                    onClick={() => { setSearchInput(""); setSearchTerm(""); setCategoryFilter("all"); setLanguageFilter("all"); setActiveTab("quiz") }}
                    className="group/btn h-10 sm:h-12 px-6 sm:px-10 bg-cyan-500 hover:bg-cyan-400 text-black font-black border-4 border-black rounded-none shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] transition-all active:translate-x-1 active:translate-y-1 active:shadow-none"
                  >
                    <span className="flex items-center gap-2 pixel-font text-[8px] sm:text-[10px]">
                      {t('selectQuiz.resetFilters')}
                      <RefreshCw className="h-3 w-3 sm:h-4 sm:w-4 group-hover/btn:rotate-180 transition-transform duration-500" />
                    </span>
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3">
                  {currentQuizzes.map((quiz) => (
                    <QuizCard
                      key={quiz.id}
                      quiz={quiz}
                      isFavorite={favoriteQuizIds.includes(quiz.id)}
                      onToggleFavorite={toggleFavorite}
                      onQuizClick={handleQuizClick}
                      getCategoryColor={getCategoryColor}
                      getQuizBackgroundImage={getQuizBackgroundImage}
                    />
                  ))}
                </div>

                {totalPages > 1 && (
                  <div className="flex justify-center items-center gap-1 sm:gap-2 mt-6 sm:mt-8 md:mt-10 mb-6 sm:mb-8">
                    <PaginationButton onClick={handlePreviousPage} disabled={currentPage === 1} icon={<ChevronLeftIcon className="h-4 w-4 sm:h-5 sm:w-5" />} />
                    <div className="flex gap-1 sm:gap-2">
                      {generatePageNumbers().map((page, i) => (
                        page === '...' ? <span key={`ellipsis-${i}`} className="px-2 py-2 text-white text-xs sm:text-sm">...</span> :
                          <button key={`page-${page}`} onClick={() => handlePageClick(Number(page))} className={`w-7 h-7 sm:w-8 sm:h-8 md:w-9 md:h-9 border-2 border-black font-bold text-[9px] sm:text-[10px] md:text-xs transition-all pixel-font ${currentPage === page ? "bg-blue-500 text-white" : "bg-white text-black hover:bg-gray-100"}`}>{page}</button>
                      ))}
                    </div>
                    <PaginationButton onClick={handleNextPage} disabled={currentPage === totalPages} icon={<ChevronRightIcon className="h-4 w-4 sm:h-5 sm:w-5" />} />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Quiz Detail Dialog */}
      <QuizDetailDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        quiz={selectedQuiz}
        onStart={handleStartQuiz}
        onTryOut={handleTryOutQuiz}
        getCategoryColor={getCategoryColor}
        favoriteCount={selectedQuiz ? totalFavorites[selectedQuiz.id] || 0 : 0}
        isLoading={dialogLoading}
      />
    </div>
  )
}

// Quiz Detail Dialog Component
function QuizDetailDialog({
  open,
  onOpenChange,
  quiz,
  onStart,
  onTryOut,
  getCategoryColor,
  favoriteCount = 0,
  isLoading = false
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quiz: any;
  onStart: () => void;
  onTryOut: () => void;
  getCategoryColor: (category: string) => string;
  favoriteCount?: number;
  isLoading?: boolean;
}) {
  const { t, i18n } = useTranslation()
  const [showContent, setShowContent] = useState(false)
  const [isDescExpanded, setIsDescExpanded] = useState(false)
  const isArabic = i18n.language === 'ar'

  const translateCategory = (category: string | undefined) => {
    return translateCategoryFn(category, t)
  }

  // Trigger animation when loading finishes
  useEffect(() => {
    if (!isLoading && quiz) {
      requestAnimationFrame(() => {
        setShowContent(true)
      })
    } else {
      setShowContent(false)
    }
  }, [isLoading, quiz])

  // Reset animation and collapse description when dialog closes
  useEffect(() => {
    if (!open) {
      setShowContent(false)
      setIsDescExpanded(false)
    }
  }, [open])

  if (!quiz && !isLoading) return null

  const totalQuestions = quiz?.question_count || quiz?.questions?.length || 0
  const timesPlayed = quiz?.played || quiz?.times_played || 0
  const getLanguageName = (code: string) => {
    if (!code) return t('languages.id') || "Indonesian"
    const lowerCode = code.toLowerCase()
    if (lowerCode === 'id' || lowerCode === 'indonesia') return t('languages.id') || "Indonesian"
    if (lowerCode === 'en' || lowerCode === 'english') return t('languages.en') || "English"
    if (lowerCode === 'ar' || lowerCode === 'arabic') return t('languages.ar') || "Arabic"
    return code
  }
  const language = getLanguageName(quiz?.language)
  const description = quiz?.description || t('selectQuiz.noDescription')

  // Description truncation logic
  const shouldTruncate = description.length > 120
  const displayedDescription = shouldTruncate && !isDescExpanded
    ? `${description.slice(0, 120)}...`
    : description

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="bg-gradient-to-br from-blue-500 to-purple-500 border-4 border-black shadow-2xl max-w-sm sm:max-w-md w-[92%] rounded-2xl p-0 overflow-hidden [&>button:last-child]:hidden fixed top-[50%] left-[50%] translate-x-[-50%] translate-y-[-50%] z-50 rtl:left-auto rtl:right-[50%] rtl:translate-x-[50%]"
      >
        {isLoading ? (
          // Loading state
          <div className="p-6 min-h-80 flex items-center justify-center">
            <div className="flex flex-col items-center justify-center">
              <div className="relative">
                {/* Outer ring spinner */}
                <div className="w-12 h-12 border-3 border-white/20 border-t-white rounded-full animate-spin"></div>
                {/* Inner icon */}
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-4 h-4 bg-white rounded-sm animate-pulse"></div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          // Content state
          <div
            className={`p-6 transition-all duration-300 ease-out ${showContent
              ? 'scale-100 opacity-100'
              : 'scale-95 opacity-0'
              }`}
          >
            {/* Custom exit button */}
            <button
              onClick={() => onOpenChange(false)}
              className="absolute top-4 right-4 rtl:right-auto rtl:left-4 text-white/70 hover:text-white transition-colors p-1"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Badges top-left */}
            <div className="flex items-center flex-wrap gap-2 mb-4 pr-8 rtl:pr-0 rtl:pl-8">
              <span className={`px-3 py-1 rounded-full text-[10px] sm:text-xs font-black border-2 border-black text-white uppercase pixel-font-sm shadow-md ${getCategoryColor(quiz?.category || 'general')} flex items-center justify-center`}>
                <span className={isArabic ? 'relative -top-[1.5px]' : ''}>
                  {translateCategory(quiz?.category)}
                </span>
              </span>
              <span className="px-3 py-1 rounded-full text-[10px] sm:text-xs font-black bg-black/20 text-cyan-300 border-2 border-black flex items-center gap-1.5 shadow-md">
                <Globe className="w-3.5 h-3.5 text-cyan-300" />
                <span className={isArabic ? 'relative -top-[5px]' : ''}>
                  {language}
                </span>
              </span>
            </div>

            {/* Main content */}
            <div className="space-y-4">
              <div className="space-y-2">
                <h3 className="text-white text-xl sm:text-2xl font-black pixel-font leading-tight wrap-break-word uppercase mt-3 drop-shadow-[0_2px_2px_rgba(0,0,0,0.6)]">
                  <span className={isArabic ? 'relative -top-1 inline-block' : ''}>
                    {quiz?.title}
                  </span>
                </h3>
                <p className="text-white/50 text-xs sm:text-sm leading-relaxed font-semibold drop-shadow-[0_1px_1px_rgba(0,0,0,0.4)]">
                  <span className={isArabic ? 'relative -top-0.5 inline-block' : ''}>
                    {displayedDescription}
                    {shouldTruncate && (
                      <button
                        onClick={() => setIsDescExpanded(!isDescExpanded)}
                        className="text-cyan-300 font-extrabold hover:text-cyan-200 transition-colors ml-1 inline-block focus:outline-none"
                      >
                        {isDescExpanded ? t('selectQuiz.dialog.showLess') : t('selectQuiz.dialog.showMore')}
                      </button>
                    )}
                  </span>
                </p>
              </div>

              {/* Horizontal Stats Row */}
              <div className="grid grid-cols-3 gap-2 py-4 border-2 border-black bg-black/20 rounded-xl my-4 text-center shadow-[4px_4px_0px_rgba(0,0,0,0.4)]">
                <div className="flex flex-col items-center justify-center">
                  <BookOpen className="w-5 h-5 text-cyan-300 mb-1 drop-shadow-[0_1.5px_0_rgba(0,0,0,0.5)]" />
                  <span className={`text-white text-base sm:text-lg font-bold pixel-font leading-none drop-shadow-[0_1.5px_0_rgba(0,0,0,0.6)] ${isArabic ? 'relative -top-1' : ''}`}>{totalQuestions}</span>
                  <span className={`text-white/80 text-[7px] sm:text-[8px] font-bold tracking-wider mt-1 uppercase leading-none ${isArabic ? 'relative -top-0.5' : ''}`}>
                    {t('selectQuiz.dialog.questions')}
                  </span>
                </div>

                <div className="flex flex-col items-center justify-center border-l-2 border-black border-r-2">
                  <Gamepad2 className="w-5 h-5 text-green-300 mb-1 drop-shadow-[0_1.5px_0_rgba(0,0,0,0.5)]" />
                  <span className={`text-white text-base sm:text-lg font-bold pixel-font leading-none drop-shadow-[0_1.5px_0_rgba(0,0,0,0.6)] ${isArabic ? 'relative -top-1' : ''}`}>{timesPlayed}x</span>
                  <span className={`text-white/80 text-[7px] sm:text-[8px] font-bold tracking-wider mt-1 uppercase leading-none ${isArabic ? 'relative -top-0.5' : ''}`}>
                    {t('selectQuiz.dialog.played')}
                  </span>
                </div>

                <div className="flex flex-col items-center justify-center">
                  <Heart className="w-5 h-5 text-pink-400 fill-current mb-1 drop-shadow-[0_1.5px_0_rgba(0,0,0,0.5)]" />
                  <span className={`text-white text-base sm:text-lg font-bold pixel-font leading-none drop-shadow-[0_1.5px_0_rgba(0,0,0,0.6)] ${isArabic ? 'relative -top-1' : ''}`}>{favoriteCount}</span>
                  <span className={`text-white/80 text-[7px] sm:text-[8px] font-bold tracking-wider mt-1 uppercase leading-none ${isArabic ? 'relative -top-0.5' : ''}`}>
                    {t('selectQuiz.dialog.favorites')}
                  </span>
                </div>
              </div>
            </div>

            {/* Action buttons */}
            <div className="pt-2 flex gap-2">
              <Button
                onClick={onTryOut}
                className="flex-1 bg-cyan-500 hover:bg-cyan-600 border-4 border-black rounded-xl text-white font-extrabold text-xs sm:text-sm py-5 sm:py-6 shadow-[4px_4px_0px_rgba(0,0,0,1)] flex items-center justify-center gap-1 transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150"
              >
                <span className={`pixel-font font-black uppercase tracking-wider ${isArabic ? 'relative -top-0.5' : ''}`}>
                  {t('common.tryOut')}
                </span>
              </Button>
              <Button
                onClick={onStart}
                className={`flex-1 ${getCategoryColor(quiz?.category || 'general')} hover:brightness-110 border-4 border-black rounded-xl text-white font-extrabold text-xs sm:text-sm py-5 sm:py-6 shadow-[4px_4px_0px_rgba(0,0,0,1)] flex items-center justify-center gap-1 transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150`}
              >
                <span className={`pixel-font font-black uppercase tracking-wider ${isArabic ? 'relative -top-0.5' : ''}`}>
                  {t('common.startQuiz')}
                </span>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function TabButton({ active, onClick, icon, label }: any) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 border-2 border-black px-3 py-2.5 text-[10px] font-bold shadow-lg transition-all duration-200 pixel-font sm:px-3 lg:px-5 sm:text-[10px] ${active ? "bg-blue-500 text-white" : "bg-white text-black hover:bg-gray-100"
        }`}
    >
      {icon}
      <span className="truncate sm:hidden lg:block">{label}</span>
    </button>
  )
}

function QuizCard({ quiz, isFavorite, onToggleFavorite, onQuizClick, getCategoryColor, getQuizBackgroundImage }: any) {
  const { t } = useTranslation()

  const translateCategory = (category: string | undefined) => {
    return translateCategoryFn(category, t)
  }

  return (
    <div
      onClick={() => onQuizClick(quiz)}
      className="group relative mx-auto w-full sm:max-w-[200px] bg-white border-2 border-black transition-all duration-300 hover:-translate-y-1 hover:shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] cursor-pointer overflow-hidden h-[225px] sm:aspect-[3/4] sm:h-auto"
    >
      <div className="absolute inset-0">
        <CachedImage
          src={getQuizBackgroundImage(quiz)}
          alt={quiz.title}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110 grayscale-[0.2] group-hover:grayscale-0"
        />
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent"></div>

      <div className="absolute top-1.5 left-1.5 right-10 rtl:right-1.5 rtl:left-auto z-10 flex items-start">
        <div className={`w-fit max-w-[calc(100%-0.25rem)] rounded-full border border-white/20 bg-black/30 px-2 py-0.5 pr-2.5 pl-2.5 rtl:pl-2.5 rtl:pr-2.5 backdrop-blur-md shadow-md ${getCategoryColor(quiz.category)}`}>
          <div className="flex w-full min-w-0 items-center gap-1">
            <div className="h-0.5 w-0.5 shrink-0 rounded-full bg-white animate-pulse"></div>
            <span className="min-w-0 max-w-full text-[5.5px] font-bold uppercase tracking-wider text-white pixel-font leading-tight whitespace-nowrap rtl:text-right">
              {translateCategory(quiz.category)}
            </span>
          </div>
        </div>
      </div>

      <div onClick={(e) => onToggleFavorite(quiz.id, e)} className="absolute top-1.5 right-1.5 rtl:left-1.5 rtl:right-auto z-20 p-1 rounded-full bg-black/40 backdrop-blur-md border border-white/20 text-white hover:bg-pink-500 transition-colors shadow-lg group/heart">
        <Heart
          className={`h-4 w-4 transition-transform group-hover/heart:scale-125 ${isFavorite ? 'text-white' : ''}`}
          fill={isFavorite ? "currentColor" : "none"}
          strokeWidth={2.5}
        />
      </div>

      <div className="absolute bottom-0 left-0 right-0 p-2 sm:p-2.5 text-white">
        <TooltipProvider delayDuration={300}>
          <Tooltip>
            <TooltipTrigger asChild>
              <h3 className="text-[11px] sm:text-xs font-bold leading-tight mb-2 group-hover:text-blue-300 transition-colors line-clamp-2 cursor-help">{quiz.title}</h3>
            </TooltipTrigger>
            <TooltipContent
              side="top"
              className="bg-slate-950 text-white border-2 border-white rounded-none shadow-[6px_6px_0px_rgba(0,0,0,1)] max-w-[280px] text-[10px] pixel-font p-3 animate-in zoom-in-90 duration-200"
            >
              {quiz.title}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>

        <div className="flex items-center justify-between gap-1 mt-1">
          <div className="flex items-center gap-1 text-[6px] sm:text-[7px] pixel-font text-white/90 transition-colors bg-white/10 px-1 py-0.5 rounded border border-white/10 backdrop-blur-sm shrink-0 uppercase">
            <HelpCircle className="h-2 w-2" />
            <span>{quiz.question_count || quiz.questions?.length || 0}</span>
          </div>
          <div className="flex items-center gap-1 text-[6px] sm:text-[7px] pixel-font text-white/90 bg-white/10 px-1 py-0.5 rounded border border-white/10 backdrop-blur-sm shrink-0 uppercase">
            <Play className="h-2 w-2 fill-current" />
            <span>{quiz.played || 0}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

function PaginationButton({ onClick, disabled, icon }: any) {
  return (
    <button onClick={onClick} disabled={disabled} className={`w-8 h-8 sm:w-10 sm:h-10 border-2 border-black flex items-center justify-center transition-all ${disabled ? "bg-gray-200 text-gray-400 cursor-not-allowed" : "bg-white text-black hover:bg-gray-100 active:translate-y-0.5"}`}>
      {icon}
    </button>
  )
}

function QuizCardSkeleton() {
  return (
    <div className="mx-auto w-full sm:max-w-[200px] bg-white/5 border-2 border-black/20 overflow-hidden h-[225px] sm:aspect-[3/4] sm:h-auto p-2.5 flex flex-col justify-end gap-2 animate-pulse">
      <div className="w-full h-4 bg-white/20 mb-1"></div>
      <div className="w-2/3 h-4 bg-white/20 mb-3"></div>
      <div className="flex gap-1.5">
        <div className="w-14 h-3 bg-white/10"></div>
        <div className="w-14 h-3 bg-white/10"></div>
      </div>
    </div>
  )
}

function PixelBackgroundElements() {
  return (
    <>
      <div className="absolute top-20 left-10 w-4 h-4 bg-blue-400 animate-float opacity-60"></div>
      <div className="absolute top-40 right-20 w-3 h-3 bg-purple-400 animate-float-delayed opacity-70"></div>
      <div className="absolute bottom-32 left-1/4 w-5 h-5 bg-cyan-400 animate-float-slow opacity-50"></div>
      <div className="absolute bottom-20 right-1/3 w-3 h-3 bg-pink-400 animate-float-delayed-slow opacity-60"></div>
      <div className="absolute top-1/2 left-20 w-4 h-4 bg-green-400 animate-float opacity-40"></div>
    </>
  )
}