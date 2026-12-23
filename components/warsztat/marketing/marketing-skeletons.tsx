'use client'

import { Skeleton } from '@/components/ui/skeleton'
import { Card } from './dashboard-parts'
import { ProfitPanelSkeleton } from '../analytics/profit-snapshot'

const Bone = ({ className }: { className: string }) => <Skeleton className={`bg-zinc-100 ${className}`} />

function KpiSkeleton() {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between"><Bone className="size-8 rounded-xl" /><Bone className="h-4 w-10" /></div>
      <Bone className="h-6 w-24" />
      <Bone className="h-3 w-32" />
    </Card>
  )
}

function BlockSkeleton({ rows = 3, className = '' }: { rows?: number; className?: string }) {
  return (
    <Card className={`flex flex-col gap-3 p-4 sm:p-5 ${className}`}>
      <Bone className="h-5 w-40" />
      {Array.from({ length: rows }, (_, i) => <Bone key={i} className="h-10 w-full rounded-xl" />)}
    </Card>
  )
}

function Loading({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className="flex min-w-0 flex-col gap-4 lg:gap-5">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

export function DashboardSkeleton() {
  return (
    <Loading label="Wczytywanie pulpitu">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:grid-rows-[auto_1fr] lg:gap-5">
        <BlockSkeleton rows={2} className="lg:col-start-3 lg:row-start-1" />
        <div className="min-w-0 lg:col-span-2 lg:col-start-1 lg:row-span-2 lg:row-start-1"><ProfitPanelSkeleton /></div>
        <BlockSkeleton rows={3} className="lg:col-start-3 lg:row-start-2 lg:self-start" />
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <KpiSkeleton key={i} />)}</div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3 lg:gap-4">
        {Array.from({ length: 6 }, (_, i) => <Card key={i} className="flex items-center gap-3 p-4"><Bone className="size-10 rounded-xl" /><div className="flex flex-1 flex-col gap-2"><Bone className="h-4 w-28" /><Bone className="h-3 w-40" /></div></Card>)}
      </div>
    </Loading>
  )
}

export function OverviewSkeleton() {
  return (
    <Loading label="Wczytywanie kosztów">
      <Card className="flex flex-col gap-3 p-5"><Bone className="h-4 w-32" /><Bone className="h-9 w-44" /><Bone className="h-3 w-56" /></Card>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <KpiSkeleton key={i} />)}</div>
      <div className="grid gap-4 lg:grid-cols-5">
        <BlockSkeleton rows={3} className="lg:col-span-3" />
        <BlockSkeleton rows={2} className="lg:col-span-2" />
      </div>
      <BlockSkeleton rows={4} />
    </Loading>
  )
}

export function StatsSkeleton() {
  return (
    <Loading label="Wczytywanie statystyk">
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <KpiSkeleton key={i} />)}</div>
      <Card className="flex flex-col gap-3 p-4 sm:p-5"><Bone className="h-5 w-40" /><Bone className="h-56 w-full rounded-xl" /></Card>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
        <BlockSkeleton rows={3} />
        <BlockSkeleton rows={3} />
      </div>
    </Loading>
  )
}
