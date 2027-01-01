# AI and automation

## [ai.aide] Aide
<!-- platforms: desktop -->
<!-- keywords: ai assistant, chatgpt, codex, chat, summarize, ask questions, connect -->

Talk with AI inside the app and have it answer questions and organize content using your material.

- **Where**: Aide in the right sidebar. Choose a model in settings → [[ui:settings.category.general.label]] → [[ui:settings.general.aide.settingsRow]] → [[ui:settings.aideDialog.models.nav]].
- **With a ChatGPT plan**: the Mac version includes the Codex it needs. On Windows, install Codex first. Choose [[ui:settings.models.chatgpt.connect]] in the [[ui:settings.models.chatgpt.plan]] row and sign in in the browser. Usage counts toward the Codex allowance of your plan.
- Without a plan, or to use another service, add a [[ui:settings.models.custom]].
- In a conversation you can [[ui:desktop.rightPanel.assistant.materialTag.add]] and add images.
- A conversation started while reading is linked to the open material. This includes the article open in Feed, even if it is not saved to the library.
- What you write in [[ui:settings.aide.instructions.section]] applies to every reply.

**Questions**

- **It says the Codex used to connect ChatGPT cannot be found?** On Windows, install Codex and choose [[ui:settings.models.chatgpt.retry]].

## [ai.permissions] Aide permissions and attached content
<!-- platforms: desktop -->
<!-- keywords: privacy, what can ai read, confirm changes, limit tokens, undo ai change -->

Decide what Aide may read and change, and what is sent along with a question.

- **Where**: [[ui:settings.general.aide.settingsRow]] → [[ui:settings.aideDialog.permissions.nav]] and [[ui:settings.aideDialog.context.nav]].
- **Reading**: turn areas on or off, such as [[ui:settings.aideDialog.permissions.read.current.title]], [[ui:settings.aideDialog.permissions.read.folder.title]], and [[ui:settings.aideDialog.permissions.read.trash.title]]. You can also limit how much is read per reply.
- **Changing**: turn actions on or off, such as [[ui:settings.aideDialog.permissions.write.createExcerpt.title]], [[ui:settings.aideDialog.permissions.write.editContent.title]], and [[ui:settings.aideDialog.permissions.write.moveAndOrder.title]]. Aide cannot do what is turned off.
- With [[ui:settings.aideDialog.permissions.askBeforeWrite.title]] on, Aide lists the changes first and makes them only after you choose [[ui:desktop.rightPanel.assistant.writeApproval.allow]]. With it off, changes are made right away. By default everything is allowed and confirmation is on.
- [[ui:settings.aideDialog.context.nav]] decides what is sent automatically for linked material. Turning something off only stops it from being sent automatically; Aide may still read it if the permissions allow.

**Questions**

- **Can I undo a mistake by Aide?** Material moved to Trash can be restored. Other changes, such as edits to text, are written straight into the library, so keep [[ui:settings.aideDialog.permissions.askBeforeWrite.title]] on and check before allowing.

## [ai.skills] Aide skills
<!-- platforms: desktop -->
<!-- keywords: prompt, saved instructions, template, fixed format, reuse request -->

Save requests you make often as skills, so you do not have to explain them each time.

- **Where**: just tell Aide, for example "always summarize articles in this format from now on".
- Matching requests use the skill automatically, or you can ask for it by name. The reply shows which skill was used.
- Ask Aide to list, change, turn off, turn on, or delete skills. Deleted skills go to the system Trash or Recycle Bin.
- A new skill works from the next reply on.
- Each skill is a `SKILL.md` file in `Widgets/Foliole Aide/Skills` in the [[ui:settings.search.libraryHome.title]] of the library. Aide only reads this file and does not run scripts in the folder.

## [ai.custom-model] Custom models
<!-- platforms: desktop -->
<!-- keywords: own api key, deepseek, local model, ollama, third-party, openai compatible -->

Let Aide use other model services with an OpenAI-compatible interface.

- **Where**: [[ui:settings.general.aide.settingsRow]] → [[ui:settings.aideDialog.models.nav]] → [[ui:settings.models.add]].
- Enter the model name, [[ui:settings.models.header.endpoint]], and [[ui:settings.models.header.key]], and choose [[ui:settings.models.test]]. Once it passes, select the model to use it.
- The model must be able to call tools; chat-only models do not work, and the test checks this. The service must support the OpenAI Chat Completions interface.
- The address must use https. Only a service running on this computer may use http.
- Costs depend on the service you use.

**Questions**

- **Why do I have to enter the key again after changing the address?** The old key is not used for a new address automatically. Enter it again and test.

## [ai.command-line] Command line and agents
<!-- platforms: desktop -->
<!-- keywords: cli, terminal, script, claude code, automation, external tools -->

Let a terminal, a script, or another AI agent read, create, and organize content in the library.

- **Where**: settings → [[ui:settings.category.general.label]] → [[ui:settings.general.externalAccess.section]] → [[ui:settings.search.aboutCli.title]]. In the Mac App Store version, choose [[ui:settings.about.cli.action.install]] and pick a directory for commands. The Windows installer and Linux packages include it.
- Then run `foliole --help` in a terminal to see what it can do. Foliole must be open; `foliole open` starts it.
- It can search and read material, create and edit, move, move to Trash and restore, and manage Virtuals and web page rules.
- Changes from the command line take effect immediately, without Aide's permissions or confirmation. Use it only with tools you trust.
- To set schedules and priorities, for example when migrating learning progress, first turn on [[ui:settings.general.agentControl.learningImport]] in the same place.
