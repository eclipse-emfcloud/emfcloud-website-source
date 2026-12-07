---
description: Form editors with the Model Hub: a Theia tree editor with JSON Forms that subscribes to model changes and edits through a Model Service.
---
# Form Implementation


![Overview of a Form with Model Hub](../../assets/img/docs/treeeditor.png)

You can build form-based editors in Theia with [JSON Forms](https://jsonforms.io) and the [Model Hub](https://github.com/eclipse-emfcloud/modelhub). The forms read and change the model through the Frontend Model Hub.

## Overview

The Theia Tree Editor framework provides base classes and service definitions that you extend to build editors for your data. For details, see the [official Theia Tree Editor documentation](https://github.com/eclipse-emfcloud/theia-tree-editor/blob/master/theia-tree-editor/DOCUMENTATION.MD).

## Integrating ModelHub

Creating a Form Editor involves two key aspects:

1. **Data provisioning**: Use the `FrontendModelHub` to fetch and manage models
2. **Change synchronization**: Implement a `ModelService` to propagate editor changes back to the ModelHub

Achieve this integration by injecting the `FrontendModelHub` into your constructor and using it within the `init` method to monitor model changes and update the form accordingly. Implement the `handleFormUpdate` method to capture and apply data changes to the ModelHub-tracked model.

## Example

Your widget should integrate the ModelHub by adding a listener within the `init` method:

```ts
this.modelHub
  .subscribe(this.getResourceUri()?.toString() ?? '')
  .then((subscription) => {
    subscription.onModelChanged = (_modelId, model, _delta) => {
      this.updateForm(model);
    };
  });
```

This listener ensures your form editor stays synchronized with any model changes in real-time.

Additionally, implement a `handleFormUpdate` method to propagate editor changes to the model:

```ts
protected override async handleFormUpdate(data: any): Promise<void> {
  const result = await this.modelService.edit(this.getResourceUri()?.toString() ?? '', data);
  this.updateForm(result.data);
}
```

This method ensures that any editor changes are immediately reflected in the model managed by the ModelHub.

The ModelService is a custom service with access to the ModelManager, see the [Custom APIs section](contributions.md#custom-apis).
