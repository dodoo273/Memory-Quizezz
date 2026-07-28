import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    const { token } = await request.json()

    if (!token) {
      return NextResponse.json({ success: false, error: 'Token is required' }, { status: 400 })
    }

    const secretKey = process.env.RECAPTHCHA_SECRET_KEY

    if (!secretKey) {
      return NextResponse.json({ success: false, error: 'Secret key not configured' }, { status: 500 })
    }

    const verifyUrl = `https://www.google.com/recaptcha/api/siteverify?secret=${secretKey}&response=${token}`

    const response = await fetch(verifyUrl, { method: 'POST' })
    const data = await response.json()

    if (!data.success) {
      return NextResponse.json({ success: false, error: 'reCAPTCHA verification failed' }, { status: 400 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('reCAPTCHA verification error:', error)
    return NextResponse.json({ success: false, error: 'Verification failed' }, { status: 500 })
  }
}
