# Access Design

A tool for agents to create HTML designs and people to review them visually.

## Language

**Design**:
An HTML and CSS representation of a proposed interface, with any required assets.

**Design folder**:
The `.design/` directory that holds designs and the information needed to view and review them together.
_Avoid_: Workspace

**Screen**:
An individual interface design shown on the canvas at a defined width and height.

**Studio**:
The read-only browser app that shows the screens of one design folder on the canvas. Studio always starts from an entry document that carries the design folder data. `access-design run` makes that document in memory and serves it locally with live updates. `access-design build` writes it as a static entry document for static hosting. `access-design export` writes a self-contained entry document for selected screens.
_Avoid_: Viewer

**Design source**:
Where Studio gets the design folder of its entry document: the design folder data and its changes, the design files, and what the kind of entry document allows. A source from `access-design run` follows live changes and reads served files. A source from `access-design build` reads served files that do not change. A source from `access-design export` reads the files in the entry document.
_Avoid_: Mode, entry kind

**Screen link**:
An element in a screen that the author marks to lead to another screen. In Studio, a reviewer follows it to focus that screen. An ordinary link in a screen is not a screen link.
_Avoid_: Note, hotspot, navigation action

**Canvas**:
The area in Studio where people view and explore the screens of a design folder.

**Page**:
A folder beneath `.design/screens/` that groups screens in the canvas. Nested folders define nested pages.
_Avoid_: Screen category

**Screen arrangement**:
The organization of a page's screens into rows and columns. Screens keep their own sizes, and Studio calculates their positions within the arrangement.

**Design library**:
A collection of design reference screens, which can be stored in an ordinary page named `library`. Studio does not treat the library as a separate page type.

**Share**:
A self-contained entry document from `access-design export` that a **share server** serves at a temporary public link. A share is a snapshot: it does not follow later changes to the **design folder**.
_Avoid_: Publish, deploy, upload, shared canvas

**Share server**:
The service that stores **shares**, serves each one at its link, and deletes it when its lifetime ends. The project runs a public share server, and teams can run their own.
_Avoid_: Backend, share service
