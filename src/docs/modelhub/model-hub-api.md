---
description: Model Hub API: access a ModelHub per context, load and save models, resolve references, change models through Model Services and validate them.
---
# Interacting with models

Applications can contain multiple model hubs, each with a unique context identifier. This allows for flexible organization based on application requirements.

Access the model hub for a specific context using the ModelHubProvider:

```ts
import { ModelHubProvider } from '@eclipse-emfcloud/model-service-theia/lib/node/model-hub-provider';
import { ModelHub } from '@eclipse-emfcloud/model-service';

@injectable()
class ModelHubExample {
  @inject(ModelHubProvider)
  modelHubProvider: ModelHubProvider

  modelHub: ModelHub;

  async initializeModelHub() {
    this.modelHub = await modelHubProvider('my-application-context');
  }
}
```

## Loading and saving models

Load models using the model hub's asynchronous API:

```ts
const modelId = 'file:///custom-editor/examples/workspace/my.custom';
const model: object = await modelHub.getModel(modelId);
```

With type safety:

```ts
const modelId = 'file:///custom-editor/examples/workspace/my.custom';
const model: CustomModelRoot = await modelHub.getModel<CustomModelRoot>(modelId);
```

Save models after changes:

```ts
// Using modelId as the commandStackId for single-model operations
const modelId = 'file:///custom-editor/examples/workspace/my.custom';
const commandStackId = modelId;
modelHub.save(commandStackId);
```

Or save all modified models:

```ts
modelHub.save();
```

## Resolving references

ModelHub represents cross-references between model elements as structured information objects:

```ts
export interface NodeInfo {
  /** URI to the document containing the referenced element. */
  $documentUri: string;
  /** Navigation path inside the document */
  $path: string;
  /** `$type` property value */
  $type: string;
  /** Name of element */
  $name: string;
  /** Generic object properties */
  [x: string]: unknown;
}

export interface ReferenceError {
  $refText: string;
  $error: string;
}

export type ReferenceInfo = NodeReferenceInfo | ReferenceError;
```

On the client side, reference resolution is simplified with utility functions:

```ts
export type Reference<T> = Partial<NodeReferenceInfo> &
  Partial<ReferenceError> & {
    element(): Promise<T | undefined>;
    error(): string | undefined;
  };

export type ReferenceFactory<T> = (info: ReferenceInfo) => Reference<T>;

export function reviveReferences<T extends object>(obj: T, referenceFactory: ReferenceFactory<T>): T {
  for (const [key, value] of Object.entries(obj)) {
    if (isReferenceInfo(value)) {
      (obj as any)[key] = referenceFactory(value);
    } else if (value && typeof value === 'object') {
      reviveReferences(value, referenceFactory);
    }
  }
  return obj;
}
```

## Changing models

Models are modified through specialized Model Services that implement domain-specific editing operations as Commands on a CommandStack:

```ts
export interface CustomModelService {
  getCustomModel(modelUri: string): Promise<CustomModelRoot | undefined>;

  unload(modelUri: string): Promise<void>;

  edit(modelUri: string, patch: Operation[]): Promise<PatchResult>;

  createNode(modelUri: string, parent: string | Workflow, args: CreateNodeArgs): Promise<PatchResult>;
}

export const CUSTOM_SERVICE_KEY = 'customModelService';

// Access and use the model service
const modelService: CustomModelService = modelHub.getModelService<CustomModelService>(CUSTOM_SERVICE_KEY);
await modelService.createNode(modelId, '/workflows/0', { type: 'AutomaticTask' });
```

## Validating models

Model validation ensures data integrity through registered Validators:

```ts
const modelId = 'file:///custom-editor/examples/workspace/my.custom';
const diagnostic = await modelHub.validateModels(modelId);
```

Validate multiple models simultaneously:

```ts
const modelId1 = 'file:///custom-editor/examples/workspace/foo.custom';
const modelId2 = 'file:///custom-editor/examples/workspace/my.custom';
const diagnostic = await modelHub.validateModels(modelId1, modelId2);
```

Or validate all currently loaded models:

```ts
const diagnostic = await modelHub.validateModels();
```

For accessing the latest known validation results without triggering revalidation:

```ts
const modelId = 'file:///custom-editor/examples/workspace/my.custom';
const currentDiagnostic = modelHub.getValidationState(modelId);
```
