import type { JSX } from "@solidjs/web"
import { DialogClose, DialogDescription, DialogTitle } from "@ui-sdk/solid/dialog"
import { IconClose } from "./Icons"

interface DialogHeaderProps {
  title: JSX.Element
  description: JSX.Element
}

export function DialogHeader(props: DialogHeaderProps) {
  return (
    <div class="shoal-dialog-header">
      <div class="shoal-dialog-heading">
        <DialogTitle>{props.title}</DialogTitle>
        <DialogDescription>{props.description}</DialogDescription>
      </div>
      <DialogClose class="shoal-icon-close" aria-label="Close">
        <IconClose width={15} height={15} />
      </DialogClose>
    </div>
  )
}
