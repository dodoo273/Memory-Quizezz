"use client"

import React from 'react'
import { Button } from '@/components/ui/button'
import { LogOut, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface LogoutConfirmationDialogProps {
  isOpen: boolean
  onConfirm: () => void
  onCancel: () => void
  userName?: string
}

export function LogoutConfirmationDialog({
  isOpen,
  onConfirm,
  onCancel,
  userName
}: LogoutConfirmationDialogProps) {
  const { t } = useTranslation()

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="relative pixel-button-container w-[95vw] max-w-sm sm:max-w-md mx-auto">
        <div className="absolute inset-0 bg-gradient-to-br from-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
        <div className="relative bg-gradient-to-br from-purple-700 rounded-lg border-4 border-black shadow-2xl p-4 sm:p-6">

          {/* Header */}
          <div className="text-center mb-10">
            <div className="w-16 h-16 mx-auto bg-white border-4 border-black rounded-lg flex items-center justify-center mb-6 shadow-[4px_4px_0px_rgba(0,0,0,1)]">
              <LogOut className="w-8 h-8 text-black" />
            </div>
            <h2 className="text-lg font-bold text-white mb-4 pixel-font">{t('logout.title') || 'KONFIRMASI'}</h2>
            <div className="px-2 sm:px-4">
              <p className="text-white/90 font-medium text-[10px] leading-relaxed pixel-font break-words">
                {t('logout.confirmMessage')}{userName ? (
                  <>, <span className="text-red-400 font-black break-all">{userName}</span>?</>
                ) : '?'}
              </p>
            </div>
          </div>

          {/* Buttons */}
          <div className="flex gap-4">
            {/* Cancel Button */}
            <div className="flex-1">
              <div className="relative pixel-button-container">
                <div className="absolute inset-0 bg-gray-950 rounded-lg transform rotate-1"></div>
                <Button
                  onClick={onCancel}
                  className="relative w-full h-12 bg-gradient-to-br from-gray-500 to-gray-600 border-4 border-black rounded-lg shadow-2xl font-bold text-white text-[10px] pixel-font transform hover:scale-105 transition-all duration-300"
                >
                  {t('common.cancel') || 'BATAL'}
                </Button>
              </div>
            </div>

            {/* Confirm Button */}
            <div className="flex-1">
              <div className="relative pixel-button-container">
                <div className="absolute inset-0 bg-red-950 rounded-lg transform rotate-1"></div>
                <Button
                  onClick={onConfirm}
                  className="relative w-full h-12 bg-gradient-to-br from-red-500 to-red-600 border-4 border-black rounded-lg shadow-2xl font-bold text-white text-[10px] pixel-font transform hover:scale-105 transition-all duration-300"
                >
                  {t('menu.logout') || 'LOGOUT'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}