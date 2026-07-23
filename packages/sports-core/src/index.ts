export type SportCode = 'cricket' | 'football';

export type SportModuleDescriptor = Readonly<{
  code: SportCode;
  displayName: string;
  eventSchemaVersion: number;
}>;
