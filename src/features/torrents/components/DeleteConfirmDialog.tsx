import { createMemo, Show } from "solid-js"
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/solid/alert-dialog"
import { BreakableName } from "../../../shared/components/BreakableName"
import type { ShoalStore } from "../../../state/store"

interface DeleteConfirmDialogProps {
  store: ShoalStore
}

export function DeleteConfirmDialog(props: DeleteConfirmDialogProps) {
  const targets = createMemo(() => {
    const ids = props.store.deleteTargetIds()
    return props.store.torrents().filter((t) => ids.includes(t.id))
  })

  const isOpen = () => targets().length > 0

  function handleAction(deleteFiles: boolean) {
    const ids = targets().map((t) => t.id)
    props.store.setDeleteTargetIds([])
    void props.store.removeTorrents(ids, deleteFiles)
  }

  return (
    <AlertDialog
      open={isOpen()}
      onOpenChange={(open) => {
        if (!open) props.store.setDeleteTargetIds([])
      }}
    >
      <AlertDialogBackdrop />
      <AlertDialogContent>
        <div class="flex flex-col gap-1 min-w-0 [&_[data-slot=alert-dialog-title]]:text-base [&_[data-slot=alert-dialog-title]]:leading-[1.35] [&_[data-slot=alert-dialog-title]]:tracking-[-0.011em] [&_[data-slot=alert-dialog-description]]:m-0 [&_[data-slot=alert-dialog-description]]:leading-[1.45] [&_[data-slot=alert-dialog-description]]:[overflow-wrap:anywhere]">
          <AlertDialogTitle>
            Remove {targets().length === 1 ? "this torrent?" : `${targets().length} torrents?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            <Show when={targets().length === 1}>
              <strong class="block mb-1 text-foreground font-medium">
                <BreakableName name={targets()[0]?.name || targets()[0]?.info_hash || ""} />
              </strong>
            </Show>
            Keep the downloaded files, or delete them from disk for good.
          </AlertDialogDescription>
        </div>

        <div class="flex items-center justify-end gap-2 pt-1 max-[640px]:flex-wrap max-[640px]:[&>[data-slot=alert-dialog-close]]:flex-auto max-[640px]:[&_[data-slot=alert-dialog-close]]:h-11">
          <AlertDialogClose>Cancel</AlertDialogClose>
          <AlertDialogClose onClick={() => handleAction(false)}>
            Remove (Keep Files)
          </AlertDialogClose>
          <AlertDialogClose
            value="confirm"
            data-variant="destructive"
            onClick={() => handleAction(true)}
          >
            Delete Files
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}
