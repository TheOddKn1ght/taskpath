# Workspace presentation

The workspace should stay quiet and readable across the existing themes. Use theme tokens for surfaces, borders, shadows, and interaction states; avoid new fixed colors or external font dependencies.

Scale corners with the surface. Use 8–10px for fields and buttons, 12px for compact cards, 16px for panels and 24px for dialogs. Keep board cards flat at rest and reserve soft elevation for hover on pointer devices and floating menus. Pair a tinted fill with an inset outline for selected segments so selection stays visible without changing layout. Keep compact task spacing and use the active theme's colors for these states.

Keep the existing system sans-serif as the default app font. Offer a book-style serif and Comic Neue in the theme dialog with a preview of each choice. Use installed serif faces and ship Comic Neue with the offline shell so the playful choice works without a system installation or third-party requests. Font and color preferences are independent. Apply the browser's choice before rendering the locked or unlocked app and keep open tabs in sync. Fall back to the default for missing or invalid preferences.

On desktop, separate identity and date information from the task toolbar so controls have a predictable row. Allow the toolbar to wrap on narrower screens. Keep the existing phone header, bottom navigation, floating task button, safe-area spacing, and touch targets.

The desktop sidebar divider spans the full page height, including the space below a short board and the bottom padding of long content. Keep that padding inside the content column so it cannot leave a gap beneath the divider. This also applies when the sidebar is collapsed.

Show synchronization status in the workspace header, beside the heading on desktop and on its own row below the heading on phones. Keep the full status text and its live announcement, including offline and pending local changes. Put the sign-in-to-sync action beside that status when authentication is required.

Board columns group tasks with restrained borders and rounded surfaces. Today keeps its existing accent treatment. Counts should read as small badges, task titles should lead their metadata, and the full-width Add task control should remain easy to discover even in an empty column. Keep archived card layout independent from board card refinements.

Keyboard focus must remain visible on search and other controls. Hover effects must not move cards or change their hit targets. Preserve reduced-motion preferences and keep task actions available on touch devices.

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

Celebrate a local completion that clears the full day's plan, including Today tasks and tasks scheduled to start on the workspace date. Filters must not hide unfinished work from this check. A deadline alone is not a plan. Moving tasks away, deleting them, opening an empty board, rollover and background sync stay quiet. Show a brief, nonblocking status with a burst of confetti. Give the confetti its own vivid palette across themes so it feels festive even on muted boards. Omit the animation for reduced motion and keep undo notices usable.

Use the same theme-aware Taskpath mark at sign-in and in the workspace. Separate the appearance control from the mark. On desktop keep navigation, help and locking reachable while scrolling a long plan. On phones keep the full vertical board and offer direct jumps between columns, without changing filters, reordering tasks or blocking a touch drag. Switching views or selecting the current tab returns to the top. The skip link targets the visible view.

Use short column-specific guidance on a new board. Make filters easy to spot and clear together while preserving Today focus. Show scheduled starts in workspace time on cards, separate from deadlines and timers. Keep actions discoverable without hovering and provide a touch equivalent of Escape for quick entry. Keyboard and menu reordering use the same visible neighbors as drag and drop, even with other tasks hidden by filters.

Keep keyboard shortcuts available from the guide and their controls. The task editor accepts Control or Command with Enter to save. Keep task and workspace menus within the available viewport, support keyboard dismissal and group related workspace choices. Across all palettes keep ordinary text at 4.5:1 or better on its surfaces, including selected accents and warnings. Keep checkboxes at 3:1 or better. Preserve the stronger text contrast of the high contrast themes.

Keep the keyboard shortcut for creating tasks in the current view, matching the New task button. While the first download is unavailable, keep account, appearance and retry options usable and make actions that require a board unavailable. Keep each running timer's clock local to its display so it does not rerender every card on the board.
