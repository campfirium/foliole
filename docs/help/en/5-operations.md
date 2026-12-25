# Commands and controls

## [operations.command-palette] Command palette
<!-- platforms: desktop -->
<!-- keywords: find a feature, where is, run command, search actions -->

Find a feature by name and run it when you do not remember where it is.

- **Where**: the [[ui:desktop.command.openCommandPalette]] button in the left toolbar.
- Type part of the name to filter.
- The available commands depend on where you are and what is open.

## [operations.hotkeys] Keyboard shortcuts
<!-- platforms: desktop -->
<!-- keywords: hotkeys, key bindings, change shortcut, conflict, toggle sidebar -->

Set the keys you prefer for common actions.

- **Where**: settings → [[ui:settings.category.hotkeys.label]].
- Search by name, or press keys to see what they do now.
- An action can have a main and a second shortcut. Clear the ones you do not need.
- Toggling the left, right, or both sidebars is also set here.
- The page warns you when two actions share the same keys or the keys are taken.

## [operations.rail] Left toolbar
<!-- platforms: desktop -->
<!-- keywords: side buttons, icon bar, add button, reorder icons -->

Choose which buttons are in the left toolbar and in what order.

- **Where**: settings → [[ui:settings.category.rail.label]].
- Turn each button on or off, drag to reorder, or move it between the top and the bottom.
- Use [[ui:settings.rail.addAction]] to add other features and pick an icon for them.
- You can restore the defaults at any time.

## [operations.document-menu] Editor menu
<!-- platforms: desktop -->
<!-- keywords: top right menu, three dots, topic menu, simplify menu -->

Choose which actions are in the menu at the top right of the editor.

- **Where**: settings → [[ui:settings.category.documentMenu.label]].
- Turn each action on or off and drag to reorder.
- Click the line between two actions to add or remove a separator.
- Use [[ui:settings.rail.addAction]] to add other features. You can also restore the defaults.

## [operations.mouse-gestures] Mouse gestures
<!-- platforms: desktop -->
<!-- keywords: right-click drag, draw a shape, record gesture, swipe -->

Hold the right mouse button and draw a shape to run an action without moving to a button.

- **Where**: settings → [[ui:settings.category.mouseGestures.label]]. The switch at the top right turns them on.
- Then hold the right button and drag in the main window. They do not work in dialogs and menus. A right-click without dragging still opens the right-click menu.
- [[ui:settings.mouseGestures.bindings.title]] comes with a set of gestures. Assign another command, or choose [[ui:settings.mouseGestures.bindings.unbound]] to disable one.
- To record your own, search in [[ui:settings.mouseGestures.bindings.title]] for a command that has no gesture, select the plus sign next to it, draw the shape in the box with the right button held, and save. If the shape is taken, you can choose [[ui:settings.mouseGestures.record.replace]].
- Change how the trail and the direction hint look in [[ui:settings.mouseGestures.display.title]].

**Questions**

- **I found the command, but there is no plus sign?** It already has a gesture. Use [[ui:settings.mouseGestures.bindings.remove]] on a recorded one, or set a built-in one to [[ui:settings.mouseGestures.bindings.unbound]], then record it again.

## [operations.context-menu] Right-click menu and web lookup
<!-- platforms: all -->
<!-- keywords: dictionary, look up word, translate selection, search engine, add website, chatgpt -->

Send selected text straight to a dictionary, a search site, or ChatGPT.

- **Where**: on a computer, right-click selected text; set it up in settings → [[ui:settings.category.webLookup.label]]. On the phone, select text and open the More menu; set it up in settings → [[ui:companion.settings.webLookup.title]].
- To add a website, choose [[ui:settings.webLookup.add]] and enter a name and link. Search for any word on that site, copy the address of the results page, and replace the word with `{selection}`.
- The link must be an http or https address and contain `{selection}`. `{title}` stands for the title of the current topic. On a computer, paste the whole address over the existing link.
- Turn off the ones you do not use.
- On a computer, you can also reorder the right-click menu and add other features with [[ui:settings.rail.addAction]].
