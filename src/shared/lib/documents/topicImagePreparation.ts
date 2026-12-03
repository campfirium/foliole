type TopicImagePreparer = (content: string) => Promise<void>;

let preparer: TopicImagePreparer | null = null;

// The editor owns images, while topics are also opened from the workspace store, which cannot import editor adapters.
export function installTopicImagePreparer(next: TopicImagePreparer | null) {
  preparer = next;
}

export async function prepareTopicImages(content: string | null | undefined) {
  if (!preparer || !content) return;
  await preparer(content).catch(() => undefined);
}
