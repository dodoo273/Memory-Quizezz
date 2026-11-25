"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"

interface QuizPaginationProps {
  currentPage: number
  totalPages: number
  onPageChange: (page: number) => void
}

export function QuizPagination({ currentPage, totalPages, onPageChange }: QuizPaginationProps) {
  if (totalPages <= 1) return null

  const pageNumbers = generatePageNumbers(currentPage, totalPages)

  return (
    <div className="flex justify-center items-center gap-1 sm:gap-2 mt-6 sm:mt-8 md:mt-10 mb-6 sm:mb-8">
      <PaginationButton
        onClick={() => onPageChange(Math.max(currentPage - 1, 1))}
        disabled={currentPage === 1}
        icon={<ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />}
      />
      <div className="flex gap-1 sm:gap-2">
        {pageNumbers.map((page, i) =>
          page === '...' ? (
            <span key={`ellipsis-${i}`} className="px-2 py-2 text-white text-xs sm:text-sm">...</span>
          ) : (
            <button
              key={`page-${page}`}
              onClick={() => onPageChange(Number(page))}
              className={`w-7 h-7 sm:w-8 sm:h-8 md:w-9 md:h-9 border-2 border-black font-bold text-[9px] sm:text-[10px] md:text-xs transition-all pixel-font ${currentPage === page ? "bg-blue-500 text-white" : "bg-white text-black hover:bg-gray-100"}`}
            >
              {page}
            </button>
          )
        )}
      </div>
      <PaginationButton
        onClick={() => onPageChange(Math.min(currentPage + 1, totalPages))}
        disabled={currentPage === totalPages}
        icon={<ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />}
      />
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

function generatePageNumbers(currentPage: number, totalPages: number): (number | string)[] {
  const pages: (number | string)[] = []
  const maxVisiblePages = 5
  if (totalPages <= maxVisiblePages) {
    for (let i = 1; i <= totalPages; i++) pages.push(i)
  } else {
    pages.push(1)
    if (currentPage > 3) pages.push('...')
    const start = Math.max(2, currentPage - 1), end = Math.min(totalPages - 1, currentPage + 1)
    for (let i = start; i <= end; i++) if (!pages.includes(i)) pages.push(i)
    if (currentPage < totalPages - 2) pages.push('...')
    if (totalPages > 1) pages.push(totalPages)
  }
  return pages
}
