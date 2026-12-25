import { Show } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import { Input } from "@ui-sdk/solid/input"
import {
  Menu,
  MenuContent,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@ui-sdk/solid/menu"
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/solid/segmented-control"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/solid/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/solid/tooltip"
import {
  IconArrowUpDown,
  IconLayoutCards,
  IconLayoutTable,
  IconMonitor,
  IconMoon,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSun,
} from "../../../shared/components/Icons"
import type { ColorSchemePreference, SortKey, ViewMode } from "../../../shared/types/shoal"
import type { ShoalStore } from "../../../state/store"
import { MobileNavDrawer } from "./MobileNavDrawer"

interface TopbarProps {
  store: ShoalStore
  onSearchRef?: (el: HTMLInputElement) => void
}

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: "added", label: "Date Added" },
  { value: "name", label: "Name" },
  { value: "progress", label: "Progress" },
  { value: "downloadSpeed", label: "Download Speed" },
  { value: "uploadSpeed", label: "Upload Speed" },
  { value: "size", label: "Size" },
]

const THEME_OPTIONS: Array<{ value: ColorSchemePreference; label: string }> = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
]

function ThemeIcon(props: { scheme: ColorSchemePreference }) {
  switch (props.scheme) {
    case "light":
      return <IconSun width={14} height={14} />
    case "dark":
      return <IconMoon width={14} height={14} />
    case "system":
      return <IconMonitor width={14} height={14} />
    default: {
      const _exhaustive: never = props.scheme
      return _exhaustive
    }
  }
}

export function Topbar(props: TopbarProps) {
  return (
    <header class="flex items-center justify-between gap-3 h-[var(--shoal-header-height)] px-5 border-b border-border bg-surface shrink-0 max-[860px]:h-auto max-[860px]:gap-2 max-[860px]:pt-[max(0.5rem,env(safe-area-inset-top))] max-[860px]:pe-[max(0.75rem,env(safe-area-inset-right))] max-[860px]:pb-2 max-[860px]:ps-[max(0.75rem,env(safe-area-inset-left))] max-[860px]:[&_[data-slot=input]]:h-11 max-[860px]:[&_[data-slot=button]]:h-11 max-[860px]:[&_[data-slot=tooltip-trigger]]:h-11 max-[860px]:[&_[data-slot=tooltip-trigger]]:w-11 max-[860px]:[&_[data-slot=tooltip-trigger]]:p-0 max-[860px]:[&_[data-slot=tooltip-trigger]]:shrink-0 max-[860px]:[&_[data-slot=menu-trigger]]:h-11 max-[860px]:[&_[data-slot=menu-trigger]]:w-11 max-[860px]:[&_[data-slot=menu-trigger]]:p-0 max-[860px]:[&_[data-slot=menu-trigger]]:shrink-0 max-[860px]:[&_[data-slot=select-trigger]]:h-11 max-[860px]:[&_[data-slot=segmented-control]]:h-11 max-[860px]:[&_[data-slot=segmented-control-item]]:h-full max-[640px]:flex-wrap">
      <div class="flex items-center gap-2 flex-1 min-w-0 max-[640px]:contents">
        <MobileNavDrawer store={props.store} />
        <div class="relative flex-1 max-w-96 min-w-32 max-[860px]:max-w-none max-[860px]:min-w-0 max-[640px]:order-1 max-[640px]:flex-[1_1_calc(100%-6.5rem)]">
          <span class="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none inline-flex">
            <IconSearch width={14} height={14} />
          </span>
          <Input
            ref={(el: HTMLInputElement) => props.onSearchRef?.(el)}
            class="w-full ps-8 pe-9 max-[860px]:pe-2.5"
            type="search"
            aria-label="Filter torrents"
            placeholder="Search torrents…"
            autocomplete="off"
            spellcheck={false}
            value={props.store.searchQuery()}
            onInput={(e) => props.store.setSearchQuery(e.currentTarget.value)}
          />
          <kbd class="absolute end-2 top-1/2 -translate-y-1/2 pointer-events-none text-[0.6875rem] text-muted-foreground max-[860px]:hidden">
            /
          </kbd>
        </div>

        <Select
          aria-label="Sort torrents"
          items={SORT_OPTIONS}
          value={props.store.sortKey()}
          onValueChange={(val) => {
            if (typeof val === "string") {
              props.store.setSortKey(val as SortKey)
            }
          }}
        >
          <SelectTrigger
            class="min-w-[10.5rem] max-[640px]:order-3 max-[640px]:flex-[1_1_0] max-[640px]:min-w-0 max-[640px]:[&_[data-slot=select-value]]:min-w-0 max-[640px]:[&_[data-slot=select-value]]:truncate"
            aria-label="Sort by"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SORT_OPTIONS.map((opt) => (
              <SelectItem value={opt.value}>{opt.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Tooltip>
          <TooltipTrigger
            class="max-[640px]:order-4"
            aria-label={props.store.sortDir() === "asc" ? "Sort ascending" : "Sort descending"}
            onClick={() => props.store.setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
          >
            <IconArrowUpDown width={14} height={14} />
          </TooltipTrigger>
          <TooltipContent>
            {props.store.sortDir() === "asc" ? "Ascending" : "Descending"}
          </TooltipContent>
        </Tooltip>
      </div>

      <div class="flex items-center gap-2 shrink-0 max-[640px]:contents">
        <SegmentedControl
          class="max-[640px]:order-5 max-[640px]:[&_[data-slot=segmented-control-item]]:px-2"
          aria-label="List layout"
          value={props.store.settings().viewMode}
          onValueChange={(val) => {
            if (val === "cards" || val === "table") {
              props.store.setViewMode(val as ViewMode)
            }
          }}
        >
          <SegmentedControlIndicator />
          <SegmentedControlItem value="cards" aria-label="Cards view">
            <IconLayoutCards width={14} height={14} />
          </SegmentedControlItem>
          <SegmentedControlItem value="table" aria-label="Compact table view">
            <IconLayoutTable width={14} height={14} />
          </SegmentedControlItem>
        </SegmentedControl>

        <Menu>
          <MenuTrigger
            class="w-8 p-0 max-[640px]:order-6"
            aria-label={`Theme: ${props.store.settings().colorScheme}`}
          >
            <Show when={props.store.settings().colorScheme} keyed>
              {(scheme) => <ThemeIcon scheme={scheme} />}
            </Show>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuRadioGroup
              aria-label="Theme"
              value={props.store.settings().colorScheme}
              onValueChange={(val) => {
                if (val === "system" || val === "light" || val === "dark") {
                  props.store.setColorScheme(val)
                }
              }}
            >
              {THEME_OPTIONS.map((opt) => (
                <MenuRadioItem value={opt.value}>
                  <span>{opt.label}</span>
                  <MenuItemIndicator />
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuContent>
        </Menu>

        <Tooltip>
          <TooltipTrigger
            class="font-mono text-[0.6875rem] tracking-[0.02em] text-muted-foreground min-w-9 max-[860px]:hidden"
            aria-label="Open command palette"
            onClick={() => props.store.setCommandPaletteOpen(true)}
          >
            ⌘K
          </TooltipTrigger>
          <TooltipContent>Command palette</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            class="max-[640px]:order-7"
            aria-label="Settings"
            onClick={() => props.store.setSettingsOpen(true)}
          >
            <IconSettings width={15} height={15} />
          </TooltipTrigger>
          <TooltipContent>Settings</TooltipContent>
        </Tooltip>

        <Button
          class="max-[640px]:order-2 max-[640px]:w-11 max-[640px]:p-0"
          data-variant="solid"
          aria-label="Add Torrent"
          onClick={() => {
            props.store.setPendingDropFiles([])
            props.store.setPendingMagnetText("")
            props.store.setPendingAddTagId(props.store.activeTagId())
            props.store.setAddDialogOpen(true)
          }}
        >
          <IconPlus width={15} height={15} />
          <span class="max-[640px]:hidden">Add Torrent</span>
        </Button>
      </div>
    </header>
  )
}
