---
description: Contributing a modeling language to the Model Hub: persistence, Model Services and commands, command stack IDs, validators and custom APIs.
---
# Contributing modeling languages

Extend the ModelHub with custom modeling languages by implementing the `ModelServiceContribution` interface, which can handle:

- Persistence (Save/Load)
- Editing (Via Model Services and Commands)
- Validation
- Triggers

Here's a minimal example:

```ts
export const CUSTOM_SERVICE_KEY = 'customModelService';

@injectable()
export class CustomModelServiceContribution extends AbstractModelServiceContribution {
  private modelService: CustomModelService;

  @postConstruct()
  protected init(): void {
    this.initialize({
      id: CUSTOM_SERVICE_KEY
    })
  }

  getModelService<S>(): S {
    if (! this.modelService){
      this.modelService = new CustomModelServiceImpl();
    }
    return this.modelService as unknown as S;
  }
}
```

A more comprehensive implementation with persistence capabilities:

```ts
export const CUSTOM_SERVICE_KEY = 'customModelService';

@injectable()
export class CustomModelServiceContribution extends AbstractModelServiceContribution {

  private modelService: CustomLanguageModelService;

  constructor(@inject(CustomLanguageModelService) private languageService: CustomLanguageModelService){
    // Empty constructor
  }

  @postConstruct()
  protected init(): void {
    this.initialize({
      id: CUSTOM_SERVICE_KEY,
      persistenceContribution: new CustomPersistenceContribution(this.languageService)
    });
  }

  getModelService<S>(): S {
    return this.modelService as unknown as S;
  }

  setModelManager(modelManager: ModelManager): void {
    super.setModelManager(modelManager);
    // Forward the model manager to our model service
    this.modelService = new CustomModelServiceImpl(modelManager, this.languageService);
  }
}

class CustomPersistenceContribution implements ModelPersistenceContribution {
  
  constructor(private languageService: CustomLanguageModelService) {
    // Empty
  }

  canHandle(modelId: string): Promise<boolean> {
    // Handle file URIs with '.custom' extension
    return Promise.resolve(modelId.startsWith('file:/') 
      && modelId.endsWith('.custom'));
  }

  async loadModel(modelId: string): Promise<object> {
    // Load model from file...
  }

  async saveModel(modelId: string, model: object): Promise<boolean> {
    // Save model to file...
  }
}
```

## Persistence

Register a `ModelPersistenceContribution` to handle model loading and saving:

```ts
@postConstruct()
protected init(): void {
  this.initialize({
    id: CUSTOM_SERVICE_KEY,
    persistenceContribution: new CustomPersistenceContribution(this.languageService)
  });
}
```

The contribution must implement three key methods:

```ts
class CustomPersistenceContribution implements ModelPersistenceContribution {
  
  constructor(private languageService: CustomLanguageModelService) {
    // Empty
  }

  canHandle(modelId: string): Promise<boolean> {
    // Handle file URIs with '.custom' extension
    return Promise.resolve(modelId.startsWith('file:/') 
      && modelId.endsWith('.custom'));
  }

  async loadModel(modelId: string): Promise<object> {
    // Load model from file...
  }

  async saveModel(modelId: string, model: object): Promise<boolean> {
    // Save model to file...
  }
}
```

## Editing Domain

Model editing is handled through the ModelManager, which is accessed via Model Services that execute Commands on CommandStacks:

### Model Service implementation

The ModelService uses the ModelManager to execute Commands that modify models:

```ts
export class CustomModelServiceImpl implements CustomModelService {
  constructor(private modelManager: ModelManager<string>) {}

  async getCustomModel(modelUri: string): Promise<CustomModelRoot | undefined> {
    const key = getModelKey(modelUri);
    return this.modelManager.getModel<CustomModelRoot>(key);
  }

  async createNode(modelUri: string, parent: string | Workflow, args: CreateNodeArgs): Promise<PatchResult> {
    const model = await this.getCustomModel(modelUri);
    if (model === undefined) {
      return {
        success: false,
        error: `Failed to edit ${modelUri.toString()}: Model not found`
      };
    }

    // Resolve parent element
    const parentPath = this.getParentPath(model, parent);
    const parentElement = getValueByPointer(model, parentPath);
    if (!isWorkflow(parentElement)) {
      throw new Error(`Parent element is not a Workflow: ${parentPath}`);
    }

    // Create new node
    const newNode = createNode(args.type, parentElement, args);

    // Create JSON patch
    const patch: Operation[] = [
      {
        op: 'add',
        path: `${parentPath}/nodes/-`,
        value: newNode
      }
    ];
    
    // Get command stack and execute command
    const stackId = getStackId(modelUri);
    const stack = this.modelManager.getCommandStack(stackId);
    const command = new PatchCommand('Create Node', modelUri, patch);
    const result = await stack.execute(command);

    // Return result
    const patchResult = result?.get(command);
    if (patchResult === undefined) {
      return {
        success: false,
        error: `Failed to edit ${modelUri.toString()}: Model edition failed`
      };
    }
    return {
      success: true,
      patch: patchResult
    };
  }
}
```

Alternative approaches for creating patch commands include using JSON Patch libraries:

```ts
// Using fast-json-patch to generate a diff
const updatedModel = deepClone(model) as CustomModelRoot;
const updatedWorkflow = getValueByPointer(updatedModel, parentPath);
updatedWorkflow.nodes.push(newNode);
const patch: Operation[] = compare(model, updatedModel);
const command = new PatchCommand('Create Node', modelUri, patch);
```

Or using the built-in Model Updater for direct editing:

```ts
// Using Model Updater for direct modification
const command = new PatchCommand('Create Node', modelUri, model => {
  const workflow = getValueByPointer(model, parentPath);
  const newNode = createNode(args.type, parentElement, args);
  workflow.nodes.push(newNode);
});
```

### Command Stack IDs

Command Stack IDs define the scope of undo/redo operations. Typical scenarios include:

- One command stack per editor (for independent editing)
- Shared command stacks for interrelated models (for consistent state)

### Model Hub Context

A Context defines the scope of a Model Hub instance, with completely independent contributions, model managers, and command stacks. Applications can define contexts based on:

- Project ID (for project isolation)
- Language ID (for language isolation)
- Or a single constant context for simpler applications

## Validators

Register validators through a ValidationContribution:

```ts
@postConstruct()
protected init(): void {
  this.initialize({
    id: CUSTOM_SERVICE_KEY,
    validationContribution: new CustomValidationContribution(this.languageService)
  });
}
```

The ValidationContribution provides a list of Validators:

```ts
class CustomValidationContribution implements ModelValidationContribution {

  constructor(private languageService: CustomLanguageModelService){
    // Empty
  }

  getValidators(): Validator[] {
    return [
      new WorkflowValidator(),
      new TaskValidator()
    ];
  }
}

class WorkflowValidator implements Validator<string> {
  async validate(modelId: string, model: object): Promise<Diagnostic> {
    // Type guard to ensure this validator only handles relevant models
    if (isWorkflow(modelId, model)){
      // Validate workflow structure
    } else {
      return ok();
    }
  }
}

class TaskValidator implements Validator<string> {
  async validate(modelId: string, model: object): Promise<Diagnostic> {
    if (isWorkflow(modelId, model)){
      const tasks = model.nodes.filter(
        node => node.type === 'AutomaticTask' 
        || node.type === 'ManualTask');
      for (const task of tasks){
        // Validate each task
      }
    } else {
      return ok();
    }
  }
}
```

## Custom APIs

Model Service Contributions expose public APIs for interaction with their models:

```ts
// Model Service definition
export interface CustomModelService {
  getCustomModel(modelUri: string): Promise<CustomModelRoot | undefined>;
  unload(modelUri: string): Promise<void>;
  edit(modelUri: string, patch: Operation[]): Promise<PatchResult>;
  createNode(modelUri: string, parent: string | Workflow, args: CreateNodeArgs): Promise<PatchResult>;
}

export const CUSTOM_SERVICE_KEY = 'customModelService';
```

The API can be accessed by any model hub client:

```ts
const customModelService = modelHub.getModelService<CustomModelService>(CUSTOM_SERVICE_KEY);
const modelUri = 'file:///custom-editor/examples/workspace/my.custom';
const customModel = await customModelService.getModel(modelUri);
const createArgs = {
  type: 'AutomaticTask',
  name: 'new task'
}
await customModelService.createNode(modelUri, customModel.workflows[0], createArgs);
```
