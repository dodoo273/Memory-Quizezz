import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'

export async function POST(request: NextRequest) {
  try {
    const { message, level = 'info' } = await request.json()
    const logLine = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}\n`
    
    const logPath = path.join(process.cwd(), 'debug.log')
    fs.appendFileSync(logPath, logLine)
    
    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to write log' }, { status: 500 })
  }
}
