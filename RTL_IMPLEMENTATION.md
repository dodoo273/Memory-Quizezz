# RTL (Right-to-Left) Implementation Guide

## Overview
This document explains the RTL implementation for Arabic language support in your Next.js + i18next project.

## Files Created

### 1. **components/providers/rtl-provider.tsx** ✅
**Purpose**: Client-side provider that detects language and sets document direction and lang attributes.

**Key Features**:
- Detects `i18n.language === 'ar'` and sets `document.documentElement.dir = 'rtl'` or `'ltr'`
- Sets `document.documentElement.lang` based on current language
- Adds/removes 'rtl' class to `<html>` element for CSS media queries
- Must be placed inside i18next provider to access language context

**Usage**: Already integrated in app/layout.tsx

---

### 2. **hooks/use-directional-icon.ts** ✅
**Purpose**: Hook to automatically swap directional icons when Arabic is active.

**Main Exports**:

```typescript
// Returns appropriate icon component based on RTL direction
useDirectionalIcon(iconType: 'arrow' | 'chevron', direction: 'left' | 'right'): LucideIcon

// Helper for spacing classes (optional, for custom implementations)
useDirectionalSpacing(ltrClass: string, rtlClass?: string): string

// Helper for margin classes (optional, for custom implementations)
useDirectionalMargin(ltrClass: string, rtlClass?: string): string
```

**Example Usage**:
```typescript
const ChevronLeftIcon = useDirectionalIcon('chevron', 'left')
const ChevronRightIcon = useDirectionalIcon('chevron', 'right')
const ArrowLeftIcon = useDirectionalIcon('arrow', 'left')

// In JSX:
<ChevronLeftIcon className="h-4 w-4" />  // Shows ChevronRight in Arabic
```

---

## Files Modified

### 1. **app/layout.tsx**
- Imported `RTLProvider`
- Wrapped application content with `RTLProvider` inside `I18nInitializer`
- This ensures RTL detection happens after i18n is initialized

### 2. **components/layout/back-button.tsx**
- Imported `useDirectionalIcon` and `useDirectionalMargin`
- Changed from static `ArrowLeft` to dynamic `ArrowIcon`
- Updated margin classes: `mr-1 sm:mr-1.5` → conditional spacing using `useDirectionalMargin`

### 3. **app/page.tsx**
- Imported `useDirectionalIcon` and `cn` utility
- Replaced hardcoded `ChevronLeft` and `ChevronRight` with dynamic icons
- Updated positioning: `left-4` → `inset-inline-start-4`, `right-4` → `inset-inline-end-4`
- Updated dropdown positioning: `right-0` → `inset-inline-end-0`
- Fixed carousel buttons with proper directional margin handling

### 4. **app/select-quiz/SelectQuizContent.tsx**
- Imported `useDirectionalIcon`
- Removed static chevron imports, using hook instead
- Updated search icon positioning: `left-3` → `inset-inline-start-3`
- Updated Input padding: `pl-10` → `ps-10` (padding-start)
- Fixed dialog close button: `right-4` → `inset-inline-end-4`
- Added RTL support for centered dialog positioning

### 5. **app/host/[roomCode]/lobby/page.tsx**
- Imported `useDirectionalIcon`
- Replaced static chevron icons with dynamic ones
- Updated copy button positioning: `right-1/right-2` → `inset-inline-end-1/end-2`
- Updated text container padding: `pr-12` → `pe-12` (padding-end)

### 6. **app/waiting-room/[roomCode]/page.tsx**
- Imported `useDirectionalIcon`
- Changed to use `ArrowLeftIcon` from hook
- Updated margin: `mr-1` → `me-1` (margin-end)
- Fixed positioning: `sm:right-4` → `sm:inset-inline-end-4`

### 7. **app/globals.css**
- Added RTL support comments explaining Tailwind utilities
- Added CSS rules for `html[dir="rtl"]` and `html[dir="ltr"]`

---

## CSS Classes Reference

### Tailwind RTL-Aware Classes Used

| Purpose                                      | LTR Class | RTL Class | Usage                      |
| -------------------------------------------- | --------- | --------- | -------------------------- |
| **Inline Start** (left in LTR, right in RTL) | `left-*`  | -         | Use `inset-inline-start-*` |
| **Inline End** (right in LTR, left in RTL)   | `right-*` | -         | Use `inset-inline-end-*`   |
| **Padding Start**                            | `pl-*`    | -         | Use `ps-*`                 |
| **Padding End**                              | `pr-*`    | -         | Use `pe-*`                 |
| **Margin Start**                             | `ml-*`    | -         | Use `ms-*`                 |
| **Margin End**                               | `mr-*`    | -         | Use `me-*`                 |

### Examples:
```html
<!-- LTR: logo on left, menu on right -->
<!-- RTL: logo on right, menu on left -->
<div className="absolute inset-inline-start-4">Logo</div>
<div className="absolute inset-inline-end-4">Menu</div>

<!-- LTR: padding on left for search icon -->
<!-- RTL: padding on right for search icon -->
<input className="ps-10" />

<!-- LTR: margin right between icon and text -->
<!-- RTL: margin left between icon and text -->
<button>
  <Icon className="me-2" />
  Text
</button>
```

---

## How It Works

### Detection Flow:
1. **User changes language** → i18n.language updates to 'ar' or other language
2. **RTLProvider useEffect triggers** → Detects language change
3. **Sets document.documentElement.dir** → 'rtl' for Arabic, 'ltr' for others
4. **Adds/removes RTL class** → Useful for CSS media queries
5. **Updates document.documentElement.lang** → For accessibility and browser settings

### Icon Swapping Flow:
1. **Component calls** `useDirectionalIcon('arrow', 'left')`
2. **Hook checks** `i18n.language === 'ar'`
3. **Returns appropriate icon**:
   - Arabic + 'left' → ArrowRight icon
   - Arabic + 'right' → ArrowLeft icon
   - English + 'left' → ArrowLeft icon
   - English + 'right' → ArrowRight icon

---

## Important Notes

### ✅ What's Handled:
- Document direction (dir attribute)
- Document language (lang attribute)
- Directional icons (arrows and chevrons)
- Inline positioning (left/right → start/end)
- Padding and margin directions

### ⚠️ What Still Needs Manual Review:
1. **Absolute positioning with left/right** in other files (e.g., login page, quiz page)
   - These should be converted to `inset-inline-start/end` on a case-by-case basis
2. **Transform classes** like `translate-x-*` may need conditional handling in some contexts
3. **Text alignment** - check if any text needs alignment adjustments
4. **Icon rotations/flips** - Some icons might need to be manually flipped (not auto-swapped)

### 🔧 Browser Support:
- Requires modern browsers supporting CSS Logical Properties
- All modern browsers (Chrome, Firefox, Safari, Edge) support these since ~2019
- IE11 not supported (but fine for modern web apps)

---

## Adding RTL Support to New Components

### Pattern for Icons:
```typescript
import { useDirectionalIcon } from '@/hooks/use-directional-icon'

export function MyComponent() {
  const ArrowIcon = useDirectionalIcon('arrow', 'left')
  
  return <ArrowIcon className="h-4 w-4" />
}
```

### Pattern for Positioning:
```typescript
// LTR: position: absolute; left: 10px;
// RTL: position: absolute; right: 10px;
<div className="absolute inset-inline-start-10">Content</div>

// LTR: position: absolute; right: 10px;
// RTL: position: absolute; left: 10px;
<div className="absolute inset-inline-end-10">Content</div>
```

### Pattern for Padding/Margin:
```typescript
// Start (LTR: left, RTL: right)
<div className="ps-4">  {/* padding-start */}
<div className="ms-2">  {/* margin-start */}

// End (LTR: right, RTL: left)
<div className="pe-4">  {/* padding-end */}
<div className="me-2">  {/* margin-end */}
```

---

## Testing RTL

1. **Change language to Arabic**:
   ```typescript
   // In any component or development tools
   localStorage.setItem('i18nextLng', 'ar')
   window.location.reload()
   ```

2. **Check document properties**:
   ```javascript
   // In browser console:
   document.documentElement.dir          // Should be 'rtl'
   document.documentElement.lang         // Should be 'ar'
   document.documentElement.classList    // Should contain 'rtl'
   ```

3. **Visual inspection**:
   - Logos should flip positions
   - Icons should be swapped (arrows/chevrons)
   - Text should be right-aligned automatically (browser default for Arabic)
   - Padding/margins should adjust direction

---

## Future Enhancements

1. **Add more directional icons** to the hook as needed
2. **Create a global RTL utility component** for common patterns
3. **Add RTL-specific animations** (scroll direction, slide direction, etc.)
4. **Create RTL test checklist** for quality assurance
5. **Consider Tailwind configuration** for custom RTL utilities if needed

---

## Related Files Summary

| File               | Change   | Impact                                |
| ------------------ | -------- | ------------------------------------- |
| RTL Provider       | Created  | Initializes RTL on language change    |
| useDirectionalIcon | Created  | Swaps directional icons automatically |
| app/layout.tsx     | Modified | Wraps app with RTLProvider            |
| back-button        | Modified | Uses directional icons                |
| app/page.tsx       | Modified | Responsive positioning + icons        |
| select-quiz        | Modified | Search positioning + pagination icons |
| lobby page         | Modified | Copy button positioning + pagination  |
| waiting-room       | Modified | Leave button icon + positioning       |
| globals.css        | Modified | Added RTL documentation               |

---

## Quick Checklist for New Pages

When creating new pages or components:
- [ ] Replace `ArrowLeft`/`ArrowRight` with `useDirectionalIcon('arrow', 'left'/'right')`
- [ ] Replace `ChevronLeft`/`ChevronRight` with `useDirectionalIcon('chevron', 'left'/'right')`
- [ ] Replace `left-*` positioning with `inset-inline-start-*`
- [ ] Replace `right-*` positioning with `inset-inline-end-*`
- [ ] Replace `pl-*` padding with `ps-*`
- [ ] Replace `pr-*` padding with `pe-*`
- [ ] Replace `ml-*` margin with `ms-*`
- [ ] Replace `mr-*` margin with `me-*`
- [ ] Test with Arabic language enabled
