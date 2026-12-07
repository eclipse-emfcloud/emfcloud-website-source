---
description: Model Hub: a TypeScript model management component with Model Services, commands, undo and redo, validation and persistence contributions.
---
# Model Hub

Model Hub is the lighter option in EMF Cloud, for tools that need no text editing and no reference indexing. For new tools with a textual syntax or many cross-references, start with [Hydranium](/documentation/hydranium/) instead.

Model Hub gives you a TypeScript API to read, change, validate and save models. Model Services change a model through patch commands, written as JSON Patch or as an updater function, on command stacks with undo and redo. You add persistence and validation through contributions. By default, models are stored as JSON files.

![Overview of the Model Hub](../../assets/img/docs/OverviewModelHubApproach.svg)

## Overall Architecture and Components

The [*Model Hub* (Typescript)](model-hub-api.md) is a model management component that gives editors, views and other components consistent access to a model, with an API to change it and to listen to its changes.

![Overview of the Model API](../../assets/img/docs/overviewModelAPI.svg)

The Model Hub is an extensible central model management component, which offers a common API to all clients for accessing and interacting with models.
As such, the model hub provides plenty of generic functionalities, such as dirty state handling of models, undo/redo, notification mechanisms for various events, etc.
It supports clients living in the frontend (browser), as well as clients that are running in a backend (e.g. node.js).

For each modeling language or format, you can register a *modeling language contribution*, which defines how certain model-specific capabilities are implemented, such as persisting models, model-specific operations or APIs that can be invoked for your model, how cross-references are to be resolved within a workspace, validation rules, etc.
This gives you full control and customizability in all relevant aspects of the model management for your modeling language, format, or data source, whether it is a JSON file, custom file format, database, or REST service that you want to make available to your clients by integrating them with the Model Hub.

You don't have to implement all of those Model Hub capabilities from scratch for every modeling language.
Instead EMF Cloud provides reusable libraries and integration code for third-party components to cover the most common choices and formats, such as JSON files.
EMF Cloud also contains libraries for connecting to the Model Hub.

To [get started](https://github.com/eclipse-emfcloud/modelhub/tree/main/examples/theia), use one of the example applications: the Model Hub examples for model management, or CrossModel for DSL support.

**Note on EMF:** If you need to support EMF-based models, there is a dedicated Java-based model management component for EMF models. For more information, please head over to the [EMF support documentation](../modelserver/index.md).
For other cases, the *Model Hub* keeps client and server in TypeScript.

## The Model Hub as central component

The EMF Cloud Model Hub serves as the central coordination hub for model management, orchestrating multiple clients (like different editors) and their interactions with models. Beyond providing a generic model access API, the Model Hub is highly extensible to support various modeling languages.


## Example Implementation

Explore detailed examples of the Model Hub approach in action:

<https://github.com/eclipse-emfcloud/modelhub/tree/main/examples/theia>

Be aware that the example does not cover all cases described above.
