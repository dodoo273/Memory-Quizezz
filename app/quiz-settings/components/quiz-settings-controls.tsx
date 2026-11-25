import { Zap, HelpCircle, Clock, Settings } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export interface GameModeButtonsProps {
  value: "easy" | "medium" | "hard"
  onChange: (value: "easy" | "medium" | "hard") => void
}

const MODE_BUTTONS: { key: "easy" | "medium" | "hard"; label: string; activeClass: string }[] = [
  { key: "easy", label: "Mudah", activeClass: "bg-green-500 text-white shadow-[2px_2px_0px_rgba(0,0,0,0.5)]" },
  { key: "medium", label: "Sedang", activeClass: "bg-yellow-500 text-white shadow-[2px_2px_0px_rgba(0,0,0,0.5)]" },
  { key: "hard", label: "Sulit", activeClass: "bg-red-500 text-white shadow-[2px_2px_0px_rgba(0,0,0,0.5)]" },
]

export function GameModeButtons({ value, onChange }: GameModeButtonsProps) {
  return (
    <div className="bg-white border-2 border-black rounded p-2 sm:p-3 pixel-setting-section sm:col-span-2">
      <div className="flex items-center gap-2 mb-2">
        <div className="w-5 h-5 bg-yellow-400 border border-black rounded flex items-center justify-center shrink-0">
          <Zap className="h-3 w-3 text-black" />
        </div>
        <span className="font-bold text-[8px] sm:text-[9px] pixel-font bg-yellow-400 border border-black rounded px-2 py-0.5">
          MODE GAME
        </span>
      </div>

      <div className="flex gap-2">
        {MODE_BUTTONS.map(mode => (
          <button
            key={mode.key}
            type="button"
            onClick={() => onChange(mode.key)}
            className={`
              flex-1 py-2 px-2 border-2 border-black rounded-lg font-bold text-[9px] sm:text-[10px] pixel-font transition-all duration-200
              ${value === mode.key ? mode.activeClass : 'bg-white text-black hover:bg-gray-100'}
            `}
          >
            {mode.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export interface QuestionCountSelectProps {
  value: string
  options: number[]
  onChange: (value: string) => void
}

export function QuestionCountSelect({ value, options, onChange }: QuestionCountSelectProps) {
  return (
    <div className="bg-white border-2 border-black rounded p-2 sm:p-3 pixel-setting-section">
      <div className="flex items-center gap-2 mb-2">
        <div className="w-5 h-5 bg-blue-300 border border-black rounded flex items-center justify-center shrink-0">
          <HelpCircle className="h-3 w-3 text-black" />
        </div>
        <span className="font-bold text-[8px] sm:text-[9px] pixel-font bg-blue-300 border border-black rounded px-2 py-0.5">
          JUMLAH SOAL
        </span>
      </div>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-full bg-white border-2 border-black rounded-none shadow-sm font-bold text-[9px] sm:text-[10px] pixel-font text-black h-8 sm:h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="bg-white border-2 border-black">
          {options.map(v => (
            <SelectItem key={v} value={String(v)} className="pixel-font text-[9px] sm:text-[10px]">
              {v} Soal
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export interface TimeLimitSelectProps {
  value: string
  onChange: (value: string) => void
}

export function TimeLimitSelect({ value, onChange }: TimeLimitSelectProps) {
  return (
    <div className="bg-white border-2 border-black rounded p-2 sm:p-3 pixel-setting-section">
      <div className="flex items-center gap-2 mb-2">
        <div className="w-5 h-5 bg-blue-500 border border-black rounded flex items-center justify-center shrink-0">
          <Clock className="h-3 w-3 text-black" />
        </div>
        <span className="font-bold text-[8px] sm:text-[9px] pixel-font bg-blue-500 border border-black rounded px-2 py-0.5">
          BATAS WAKTU
        </span>
      </div>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-full bg-white border-2 border-black rounded-none shadow-sm font-bold text-[9px] sm:text-[10px] pixel-font text-black h-8 sm:h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="bg-white border-2 border-black">
          <SelectItem value="5" className="pixel-font text-[9px] sm:text-[10px]">5 Menit</SelectItem>
          <SelectItem value="10" className="pixel-font text-[9px] sm:text-[10px]">10 Menit</SelectItem>
          <SelectItem value="15" className="pixel-font text-[9px] sm:text-[10px]">15 Menit</SelectItem>
          <SelectItem value="20" className="pixel-font text-[9px] sm:text-[10px]">20 Menit</SelectItem>
          <SelectItem value="25" className="pixel-font text-[9px] sm:text-[10px]">25 Menit</SelectItem>
          <SelectItem value="30" className="pixel-font text-[9px] sm:text-[10px]">30 Menit</SelectItem>
        </SelectContent>
      </Select>
    </div>
  )
}

export function SettingsLoadingCard() {
  return (
    <div className="relative inline-block mb-6">
      <div className="absolute inset-0 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
      <div className="relative bg-gradient-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6">
        <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
          <Settings className="h-8 w-8 text-black animate-spin" />
        </div>
        <h3 className="text-lg font-bold text-white mb-2 pixel-font">MEMUAT...</h3>
        <p className="text-white/80 pixel-font-sm">MENYIAPKAN PENGATURAN KUIS</p>
      </div>
    </div>
  )
}

