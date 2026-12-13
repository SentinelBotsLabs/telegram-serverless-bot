export class BotApiError extends Error {
  constructor(code, description, method = 'unknown', parameters = undefined) {
    super(`${code}: ${description}`);
    this.name = 'BotApiError';
    this.code = code;
    this.description = description;
    this.method = method;
    this.parameters = parameters;
  }
}

export class EndpointError extends Error {
  constructor(description, parameters = undefined) {
    super(description);
    this.name = 'EndpointError';
    this.description = description;
    this.parameters = parameters;
  }
}

export class TaskError extends Error {
  constructor(type, description = type, parameters = undefined) {
    super(description);
    this.name = 'TaskError';
    this.type = type;
    this.description = description;
    this.parameters = parameters;
  }
}

export class CacheError extends Error {
  constructor(type, description = type, parameters = undefined) {
    super(description);
    this.name = 'CacheError';
    this.type = type;
    this.description = description;
    this.parameters = parameters;
  }
}

export class KvError extends Error {
  constructor(type, description = type, parameters = undefined) {
    super(description);
    this.name = 'KvError';
    this.type = type;
    this.description = description;
    this.parameters = parameters;
  }
}
