---
title: Documentation: Hydranium, Model Hub and EMF Model Server
description: EMF Cloud documentation for Hydranium, Model Hub and the EMF Model Server, with a guide to which one fits, plus talks and articles.
---
# Documentation

EMF Cloud has three components, each with its own documentation. Most new tools start with Hydranium. To see it first, open the [live demo](https://eclipse-emfcloud.github.io/hydranium/) or read [how the architecture works](/architecture/).

## Doc sets

### [Hydranium](/documentation/hydranium/)

Use Hydranium for new modeling tools and for migrations. You define your language as a Langium grammar, and the text, diagram and form editors all work on one live model. [Getting started](/documentation/hydranium/adopting/getting-started/) runs `npx @hydranium/cli init` and takes you to a running language server. Hydranium is alpha and its API still changes between releases, so pin exact versions. [Status and limitations](/documentation/hydranium/adopting/status/) says when to use it now and when to wait.

### [Model Hub](modelhub/index.md)

Model Hub fits tools that need no text editing or reference indexing and can keep their models in JSON files. It is a TypeScript model API, in which Model Services change models through commands with undo and redo, and contributions add persistence and validation.

### [EMF Model Server](modelserver/index.md)

The EMF Model Server is for EMF models that cannot move yet. It is written in Java and gives web editors access to EMF models over REST and JSON-RPC.

## Which component fits

<!-- include: path-decision -->

## Articles and talks

Posts from 2026 on the EclipseSource blog:

- [How to build tools and IDEs in 2026](https://eclipsesource.com/blog/2026/09/23/how-to-build-tools-and-ides-in-2026/)
- [Modernizing Eclipse RCP applications and tools in 2026](https://eclipsesource.com/blog/2026/10/06/migrating-eclipse-rcp-applications-and-tools-in-2026/)
- [AI for AUTOSAR modeling: our OCX demo](https://eclipsesource.com/blog/2026/10/13/ai-for-autosar-modeling-our-ocx-demo/)
- [Teaching diagrams to talk: GLSP meets the Model Context Protocol](https://eclipsesource.com/blog/2026/06/18/glsp-meets-model-context-protocol/)

Older articles (2019 to 2021), mostly on the EMF Model Server, Theia and GLSP:

- [The EMF Cloud Model Server](https://eclipsesource.com/blogs/2021/02/25/the-emf-cloud-model-server/)
- [How to build a tree editor in Eclipse Theia](https://eclipsesource.com/blogs/2021/02/03/how-to-build-a-tree-editor-in-eclipse-theia/)
- [A web-based modeling tool based on Eclipse Theia, EMF Cloud and GLSP](https://eclipsesource.com/blogs/2020/07/24/a-web-based-modeling-tool-based-on-eclipse-theia/)
- [Introducing EMF Cloud](https://eclipsesource.com/blogs/2019/12/16/introducing-emf-cloud/)
- [Web-based diagram editor features in Eclipse GLSP](https://eclipsesource.com/blogs/2021/02/10/web-based-diagram-editor-features-in-eclipse-glsp/)
- [GLSP: Diagrams in VS Code, Theia, Eclipse and plain HTML](https://eclipsesource.com/blogs/2021/01/27/glsp-diagrams-in-vs-code-theia-eclipse-and-plain-html/)

Talks:

- EclipseCon 2023: [Building cloud-native (modeling) tools](https://www.youtube.com/watch?v=U0TRt3aukTc)
- EclipseCon 2021: [Model validation, diffing and more with EMF Cloud](https://www.youtube.com/watch?v=mEr-v8t2ZQ8)
- Eclipse Cloud Tool Time, June 2021: [Web-based tools, built with Eclipse only](https://www.youtube.com/watch?v=5oXC_smkAik)
- Eclipse Cloud Tool Time, March 2021: [Web-based modeling tools with EMF Cloud](https://www.youtube.com/watch?v=qjris1CdJow)
- EclipseCon 2020: [Ecore tools in the cloud, behind the scenes](https://www.youtube.com/watch?v=YQyaCR_V5zc)
- EclipseCon 2020: [Diagram editors in the web with Eclipse GLSP](https://www.youtube.com/watch?v=tqcCUxtyslE)
- EclipseCon 2019: [Lifting the greatness of EMF into the cloud with EMF Cloud](https://www.youtube.com/watch?v=ezX0DIeR3ek)

## Help

Ask questions in [GitHub Discussions](https://github.com/eclipse-emfcloud/emfcloud/discussions). For professional support, see [Support](/support/).
