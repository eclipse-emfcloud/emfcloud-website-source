---
description: Diagram editors with the Model Hub: a GLSP source model storage, a GModel factory and model operations through a Model Service.
---
# Diagram Editor Implementation


![Overview of GLSP with Model Hub](../../assets/img/docs/diagramanimated.gif)

## Introduction

You can build diagram editors with the [GLSP framework](https://eclipse.dev/glsp/) on top of the [Model Hub](https://github.com/eclipse-emfcloud/modelhub). The GLSP diagram editor reads and changes the model through the `ModelHub` and `ModelService` interfaces.

## ModelHub Integration

### SourceModelStorage

The source model storage handles persistence of source models — loading from and saving to the model state. A source model is the underlying data model from which the diagram's graphical representation (graph model) is generated.

With ModelHub integration, these responsibilities are elegantly handled by the `ModelHub` itself, which provides:

- Model loading
- Subscription to model changes
- Dirty state tracking
- Model saving functionality

### GModelFactory

The graph model factory transforms the source model (from the model state) into a graphical representation (`GModelRoot`). For complex transformations like creating edges, the `CustomModelService` provides reference resolution capabilities.

### Model Operations

Operations on the model are forwarded to the [CustomModelService](contributions.md#model-service-implementation), which provides specialized functions for model manipulation — such as dedicated create/delete functions that incorporate diagram-specific data like canvas positions.

## Example

### WorkflowModelStorage

The `WorkflowModelStorage` demonstrates how to load and save source models via the `ModelHub`:

#### Load the source model

Fetch the `CustomModelRoot` from the `modelHub`:

```typescript
this.modelHub.getModel<CustomModelRoot>(modelUri);
```

<details><summary>Detailed implementation</summary>

```typescript
  async loadSourceModel(action: RequestModelAction): Promise<void> {
    const modelUri = this.getUri(action);
    const customModel = await this.modelHub.getModel<CustomModelRoot>(modelUri);
    if (!customModel && customModel.workflows.length < 1)) {
      throw new GLSPServerError('Expected Model with at least one workflow');
    }
    this.modelState.setSemanticRoot(modelUri, customModel);
    this.subscribeToChanges(modelUri);
  }
```

</details>

#### Subscribe to model changes

Maintain real-time synchronization with model changes:

```typescript
this.subscription = this.modelHub.subscribe(modelUri);
this.subscription.onModelChanged = async (modelId: string, newModel: object) => {
  // handle model update
}
```

<details><summary>Detailed implementation</summary>

```typescript
private subscribeToChanges(modelUri: string): void {
    this.subscription = this.modelHub.subscribe(modelUri);
    this.subscription.onModelChanged = async (modelId: string, newModel: object) => {
      if (!newModel || newModel.workflows.length < 1) {
        throw new GLSPServerError('Expected Model with at least one workflow');
      }
      this.modelState.setSemanticRoot(modelId, newModel);
      const actions = await this.submissionHandler.submitModel();
      const dirtyStateAction = actions.find(action => action.kind === SetDirtyStateAction.KIND);
      if (dirtyStateAction && SetDirtyStateAction.is(dirtyStateAction)) {
        dirtyStateAction.isDirty = this.modelHub.isDirty(this.modelState.semanticUri);
      }
      this.actionDispatcher.dispatchAll(actions);
    };
  }
```

</details>

#### Save model

Trigger model saving through the ModelHub:

```typescript
this.modelHub.save(modelUri)
```

<details><summary>Detailed implementation</summary>

```typescript
async saveSourceModel(action: SaveModelAction): Promise<void> {
    const modelUri = action.fileUri ?? this.modelState.semanticUri;
    if (modelUri) {
      await this.modelHub.save(modelUri);
    }
  }
```

</details>

### CustomGModelFactory

Resolve references using the `CustomModelServer` to properly translate the source model into a `GModelRoot`:

```typescript
  @inject(CustomModelServer)
  protected modelServer: CustomModelServer;

  ...

  protected async createEdge(edge: Flow): Promise<GEdge> {
    const [sourceNode, targetNode] = await Promise.all([
      this.modelServer.resolve<Node>(edge.source as Required<NodeReferenceInfo>),
      this.modelServer.resolve<Node>(edge.target as Required<NodeReferenceInfo>)
    ]);
    return GEdge.builder()
      .id(edge.id)
      .sourceId(sourceNode.id)
      .targetId(targetNode.id)
      .build();
  }
```

### Model Operations via the CustomModelService

Forward model operations to the `CustomModelService` for clean, maintainable code:

```typescript
  override createCommand(operation: CreateNodeOperation): MaybePromise<Command | undefined> {
    return new CustomModelCommand(
      this.modelState,
      this.serializer,
      () => this.createWorkflowNode(operation)
    );
  }

  async createWorkflowNode(operation: CreateNodeOperation): Promise<void> {
    const container = this.modelState.semanticRoot;
    const modelService = this.modelHub.getModelService<CustomModelService>(CUSTOM_SERVICE_KEY);
    const modelId = this.modelState.semanticUri;
    await modelService?.createNode(modelId, container.workflows[0], {
      posX: this.getLocation(operation)?.x ?? Point.ORIGIN.x,
      posY: this.getLocation(operation)?.y ?? Point.ORIGIN.y,
      type: this.getNodeType(operation)
    });
  }
```

This approach works for all diagram editor operations including deleting elements, resizing, repositioning, and editing labels.
