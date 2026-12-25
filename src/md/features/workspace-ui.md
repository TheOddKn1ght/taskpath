# Workspace presentation

Keep the locked page and unlocked workspace separate. Group board interactions, picker controls and workspace coordination by feature under `public/ui/`. Keep quick-entry drafts above the view switcher so they survive navigation. Share one active picker panel across the workspace. Locking must clear both and remove the workspace's task tools, event listeners and notifications.

Start at the [app shell](../../../public/ui/app.tsx) for authentication and the [workspace](../../../public/ui/workspace/index.tsx) for view and dialog selection. The [board](../../../public/ui/board/index.tsx) groups visible tasks into columns. The [picker entry point](../../../public/ui/pickers/index.ts) lists the controls backed by the shared dialog.

The workspace should stay quiet and readable across the existing themes. Use theme tokens for surfaces, borders, shadows, and interaction states; avoid new fixed colors or external font dependencies.

Scale corners with the surface. Use 8–10px for fields and buttons, 12px for compact cards, 16px for panels and 24px for dialogs. Keep board cards flat at rest and reserve soft elevation for hover on pointer devices and floating menus. Pair a tinted fill with an inset outline for selected segments so selection stays visible without changing layout. Keep compact task spacing and use the active theme's colors for these states.

Keep the existing system sans-serif as the default app font. Offer a book-style serif and Comic Neue in the theme dialog with a preview of each choice. Use installed serif faces and ship Comic Neue with the offline shell so the playful choice works without a system installation or third-party requests. Font and color preferences are independent. Apply the browser's choice before rendering the locked or unlocked app and keep open tabs in sync. Fall back to the default for missing or invalid preferences.

On desktop, separate identity and date information from the task toolbar so controls have a predictable row. Allow the toolbar to wrap on narrower screens. Keep the existing phone header, bottom navigation, floating task button, safe-area spacing, and touch targets.

The desktop sidebar divider spans the full page height, including the space below a short board and the bottom padding of long content. Keep that padding inside the content column so it cannot leave a gap beneath the divider. This also applies when the sidebar is collapsed.

Show synchronization status in the workspace header, beside the heading on desktop and on its own row below the heading on phones. Keep the full status text and its live announcement, including offline and pending local changes. Put the sign-in-to-sync action beside that status when authentication is required.

Board columns group tasks with restrained borders and rounded surfaces. Today keeps its existing accent treatment. Counts should read as small badges, task titles should lead their metadata, and the full-width Add task control should remain easy to discover even in an empty column. Keep archived card layout independent from board card refinements.

Keyboard focus must remain visible on search and other controls. Hover effects must not move cards or change their hit targets. Preserve reduced-motion preferences and keep task actions available on touch devices.

Keep the first cards of each column and the entire single-column phone board at their actual heights. Replacing an estimated height during a tap can move the intended target between press and release. A phone column jump should highlight the requested column even when several short columns share the last screen.

During a task drag, reserve the card's original space. Use the midpoints of the visible cards to place a single insertion line, including in gaps, after the last card, and at the top of an empty column. On a filtered board, insert before the indicated visible task or append to the column. Returning to the original visible slot, cancelling, or releasing outside a column must leave the saved order untouched.

Temporary notices and floating board controls must not intercept drops. Hide them while dragging and check the position again once the board is unobscured, even under a stationary finger.

Touch and pen drags start from the handle after a small movement. Show the task title above the pointer and scroll progressively faster near the edges of the usable board viewport, accounting for the phone's bottom navigation. Keep ordinary card swipes available for scrolling and preserve the keyboard move actions. Commit a successful drop through the usual offline task move.

The disposable QA workspace should exercise populated columns and secondary views: mixed categories and tags, short and long notes, overdue and future dates relative to launch time, reminder-only tasks, running and paused timers, completion history, archived tasks, and previewable files. Keep fixture data encrypted through the normal storage formats and confined to the QA launcher.

Calendar remembers Month, Week or 3 days and defaults to Week. Center 3 days on the selected date, initially today. Move by one day per step or swipe so adjacent dates stay in context. Keep all seven Monday-first columns visible on phones. Pin the date headers and due row above a vertically scrolling day, highlight today, and mark the current workspace time. Show scheduled work as timed intervals, reminders as timed markers, and overlapping items side by side. Keep Month and its selected-day agenda available for reading full titles.

Use the same task colors across calendar layouts. Completed tasks are green. Unfinished tasks with a running timer or recorded work are blue, including paused work. Other open tasks are gray. Board columns describe planning dates and do not establish progress. Keep title contrast and identify progress in accessible labels.

Use plain rounded task bubbles in Month, the selected-day agenda and both time grids. Show the name and applicable time range without leading stripes, icons or metadata badges. Use the same bubbles on phones in place of month markers. When space is tight, prioritize the title and retain full times and task details in accessible labels and the editor.

Center each weekday and date over its own time column at every width. Use the workspace font for hour labels and align them with the hour lines. Whenever today is visible, show the workspace clock in the time gutter and a moving line across the grid, emphasized in today's column. Keep the clock badge, line and dot cherry red across themes so they stay distinct from deadline warnings. Hide any hour label that would overlap the clock.

Selecting an empty time opens a draft with a 30-minute schedule. Moving or resizing a block changes only its schedule in 15-minute increments. Long press starts a touch move, swiping moves the visible range, and ordinary vertical gestures scroll. Offer the same scheduling controls through the keyboard-accessible editor. Cancelled gestures must leave saved tasks unchanged.

Responsive spacing should keep related controls together. Use two board columns and a separate search row at tablet widths where the sidebar would squeeze four columns. Keep phone menus above the tab bar and align archived tags with the title. Keep the floating New task button on the board. In secondary views that offer New task, put it in the phone header so it cannot cover calendar entries, charts, file or timer actions. Truncate long filter labels visually while retaining their full accessible names. Keep reminder text above its actions on narrow screens.

Give dialog copy, fields and buttons distinct spacing so focus outlines never cross adjacent text. Keep phone close targets at least 44px square. Align schedule inputs in pairs where they fit, stack them on narrow phones and keep the editor actions in balanced rows. Show the selected hour and minute when a time picker opens. Separate imported titles from their metadata.

Base Today and Tomorrow in due dates and schedules on the workspace day. Reminders use the device's calendar and require an explicit time. Date and time fields accept Enter to apply just the picker. Keep actions clear of the scrollable choices, keep focused inputs visible when the keyboard opens, and reflect typed times in the hour and minute lists. Bring invalid fields and messages into view, including when a collapsed schedule blocks saving.

In searchable pickers, focus the search field on desktop and avoid opening the phone keyboard automatically. Let the arrow keys enter the results and prefer an exact tag name on Enter, including when a longer match sorts first.

Celebrate a local completion that clears the full day's plan, including Today tasks and tasks scheduled to start on the workspace date. Filters must not hide unfinished work from this check. A deadline alone is not a plan. Moving tasks away, deleting them, opening an empty board, rollover and background sync stay quiet. Show a brief, nonblocking status with a burst of confetti. Give the confetti its own vivid palette across themes so it feels festive even on muted boards. Omit the animation for reduced motion and keep undo notices usable.

Use the same theme-aware Taskpath mark at sign-in and in the workspace. Separate the appearance control from the mark. On desktop keep navigation, help and locking reachable while scrolling a long plan. On phones keep the full vertical board and offer direct jumps between columns, without changing filters, reordering tasks or blocking a touch drag. Switching views or selecting the current tab returns to the top. The skip link targets the visible view.

Use short column-specific guidance on a new board. Make filters easy to spot and clear together while preserving Today focus. Show scheduled starts in workspace time on cards, separate from deadlines and timers. Keep actions discoverable without hovering and provide a touch equivalent of Escape for quick entry. Keyboard and menu reordering use the same visible neighbors as drag and drop, even with other tasks hidden by filters.

Keep keyboard shortcuts available from the guide and their controls. The task editor accepts Control or Command with Enter to save. Keep task and workspace menus within the available viewport, support keyboard dismissal and group related workspace choices. Across all palettes keep ordinary text at 4.5:1 or better on its surfaces, including selected accents and warnings. Keep checkboxes at 3:1 or better. Preserve the stronger text contrast of the high contrast themes.

Keep the keyboard shortcut for creating tasks in the current view, matching the New task button. While the first download is unavailable, keep account, appearance and retry options usable and make actions that require a board unavailable. Keep each running timer's clock local to its display so it does not rerender every card on the board.

Give the full board direct access to overdue and due-today work across columns. Count open tasks matching the current category and tag in workspace time. Hide empty shortcuts and leave Today focus quiet. Show the same deadlines in Stats, distinct from the Today and This Week planning columns. Let people open the tasks behind each current count. Use a temporary filtered search so returning to regular search retains its query, filters and place. Escape should close the search dialog without erasing the query. Keep Undo reachable when an edit returns to search.

Allow date and greeting information to yield space to the full sync status on narrow desktops. On a long phone board, indicate the current column in the jump bar and leave enough scroll space for the last actions to clear the floating New task button. Keep navigation and action targets usable without horizontal scrolling. Explain planning, dates, offline storage and shortcuts in a scannable guide.

Calendar overflow counts are actions. In Month, take focus to the selected day's full agenda. In Week and 3 days, keep the pinned deadline row short and offer the full list for a busy date without changing the layout or losing the visible hours. Preserve the time of day when paging through ranges. Today brings the workspace clock back into view even on the current range.

A calendar move or resize tracks the time under the pointer even while the grid or page scrolls. Preserve the grab offset and check the release position before saving. Only apply the change if the original schedule still matches the locally saved task. If another edit changed it during the gesture, keep that change and explain why the drop did not apply.

Keep keyboard focus on timed work visible below the pinned date and deadline rows. In Month, selecting a date or its overflow count brings the agenda into view and offers a direct return to that date. Keep open tasks first. Within each group, show timed work and reminders chronologically before date-only deadlines. Show full schedule, reminder and deadline details in the agenda. A narrow month cell may show only the start time if the range would wrap.

Keep titles and actions readable on short and narrow cards. Use compact tag treatments in the archive and show schedule and tracked time in archived details. Make the duration and status controls line up in the timer list. Show the difference between a disabled control and work in progress.

Size the statistics grid to the available content width, including when the sidebar is collapsed. Keep related counts in even rows so the last tile does not appear to belong to another group.

Give sign-in a quiet illustration of a winding path. Keep it local, decorative and responsive to the chosen palette. Make the form the priority on small and short screens. Returning users should see the saved ID and reach the password without dismissing welcome screens. Carry the same visual language into the empty board, with brief guidance and nearby actions. On phones, align the illustrations across columns regardless of guidance length. Keep a populated board compact. Make the current workspace date clear and keep column names available while reading long lists on desktop.

A checkmark can send a task far outside the viewport, especially in Today focus. Offer Undo for completion from the board and timer list. Return it to its original column and place, including among filtered-out neighbors. Restore the saved planning dates and rank so a moved neighbor cannot block recovery and a day or week rollover still applies. Keep elapsed time and leave timers paused as with any other reopen. Undo must match the exact saved completion or deletion. Explain if a newer edit prevents it. Keep keyboard focus near the original task after checking it off.

Clicking a task's note preview or date should open the full task. Keep timers, tags, menus and drag gestures independent. Mark the selected tag on matching cards and let a second press remove that tag filter. Support Control or Command with Z while a workspace Undo notice is visible. Leave text editing, dialogs and menus in control of their own keyboard input.

Quick entry should stay ready for another task after saving. If focus moved elsewhere during the save, leave it there.

Keep the search field, count and filter toggle reachable while reading results or browsing a long tag list. Use one scrolling area below them and fit it above the phone keyboard. Let people clear restrictive filters without losing their words. Keep keyboard navigation continuous across result pages, with one tab stop in the list. Preserve the query, filters and position when returning from task details. Limit note previews to whole graphemes without scanning every character again as the selection moves.

Show scheduled starts, deadlines and reminder times in search and Stats review results so people can distinguish similar tasks without opening them. Match the board's time conventions. Keep long tags and chart tooltips within the available width.

Keep up to ten recent completion, archive and deletion actions available for Undo in the unlocked workspace. Show one action at a time, newest first, with enough context to identify its task. Pause the timeout while the user hovers over the notice or focuses its controls. Clear the history on dismissal, timeout or lock.

Retire an Undo action when its task is reopened, restored or edited. Keep older unrelated actions usable. For a batch, keep the action as long as any of its tasks can still be restored. Recheck the version at the time of the write in case of a race.

On a long board, use the arrow keys to reach neighboring cards without tabbing through every control. Home and End reach the first and last cards in a group. Keep normal keyboard behavior inside controls. Make column jumps and filtered counts available when the board spans multiple rows. Base the desktop column count on the available board width so collapsing the sidebar can reveal the full board. Give deadlines distinct text and shape even when a card also has a schedule.

In Week and 3 days, offer an agenda for the visible dates. This gives narrow or overlapping blocks a full-size target without changing the schedule, layout preference or scroll position. Use the same filtered entries, order and time details as the Month agenda. Keep the time visible on compact blocks when it fits. Keep date headers available for adding deadlines. Identify paused or dismissed reminders in agendas and search results.

Keep pasted titles and notes intact in the draft when they exceed the task limits. Identify the field that needs shortening and let the user correct it before saving. Keep the active field and its error visible as the phone keyboard opens. Reveal scheduling controls when expanded and keep keyboard focus near a removed tag.

A reminder for today temporarily shows Today as the draft column. If the reminder changes before saving, return to the user's chosen column. Saving with the reminder still applies the usual Today rule.
