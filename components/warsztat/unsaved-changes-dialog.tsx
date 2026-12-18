'use client'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cancelLeave, confirmLeave, usePendingLeave } from '@/lib/unsaved-changes'

export function UnsavedChangesDialog() {
  const open = usePendingLeave()
  return (
    <Dialog open={open} onOpenChange={(next) => !next && cancelLeave()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Masz niezapisane zmiany</DialogTitle>
          <DialogDescription>Jeśli wyjdziesz teraz, zmiany przepadną. Zostań i kliknij „Zapisz zmiany” na dolnym pasku, żeby je zachować.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={confirmLeave}>Wyjdź bez zapisywania</Button>
          <Button type="button" autoFocus onClick={cancelLeave}>Zostań i zapisz</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
