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
    <header class="shoal-topbar">
      <div class="shoal-topbar-left">
        <MobileNavDrawer store={props.store} />
        <div class="shoal-search-wrap">
          <span class="shoal-search-icon">
            <IconSearch width={14} height={14} />
          </span>
          <Input
            ref={(el: HTMLInputElement) => props.onSearchRef?.(el)}
            type="search"
            aria-label="Filter torrents"
            placeholder="Search torrents…"
            autocomplete="off"
            spellcheck={false}
            value={props.store.searchQuery()}
            onInput={(e) => props.store.setSearchQuery(e.currentTarget.value)}
          />
          <kbd class="shoal-search-kbd">/</kbd>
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
          <SelectTrigger class="shoal-sort-select" aria-label="Sort by">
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
            class="shoal-sort-dir"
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

      <div class="shoal-topbar-right">
        <SegmentedControl
          class="shoal-view-toggle"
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
            class="shoal-theme-trigger"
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
            class="shoal-command-trigger"
            aria-label="Open command palette"
            onClick={() => props.store.setCommandPaletteOpen(true)}
          >
            ⌘K
          </TooltipTrigger>
          <TooltipContent>Command palette</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            class="shoal-settings-trigger"
            aria-label="Settings"
            onClick={() => props.store.setSettingsOpen(true)}
          >
            <IconSettings width={15} height={15} />
          </TooltipTrigger>
          <TooltipContent>Settings</TooltipContent>
        </Tooltip>

        <Button
          class="shoal-add-btn"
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
          <span>Add Torrent</span>
        </Button>
      </div>
    </header>
  )
}
