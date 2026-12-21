import type { ApprovalStatus, CreatePostsBody, PostInput, PostStatus } from "./postfast"

/** POST /social-posts takes 1 to 15 posts. */
export const MAX_POSTS_PER_REQUEST = 15

export type AccountTarget = {
    id: string
    platform: string
    /** A board's `boardId`, for a Pinterest account. */
    pinterestBoardId?: string
    /** A location's `locationId`, for a Google Business Profile account. */
    gbpLocationId?: string
}

/** One post to create, tagged with what the caller needs to report its outcome. */
export type PlannedPost<Tag> = {
    tag: Tag
    input: PostInput
    controls?: Record<string, string>
}

export type PlannedRequest<Tag> = {
    tags: Tag[]
    body: CreatePostsBody
}

/**
 * The per-post settings a network needs. PostFast applies `controls` to every post of a
 * request, so posts with different controls go in different requests.
 */
export const controlsFor = (target: AccountTarget, url: string): Record<string, string> | undefined => {
    if (target.platform === "PINTEREST" && target.pinterestBoardId) {
        return { pinterestBoardId: target.pinterestBoardId, ...(url ? { pinterestLink: url } : {}) }
    }
    if (target.platform === "GOOGLE_BUSINESS_PROFILE" && target.gbpLocationId) {
        return {
            gbpLocationId: target.gbpLocationId,
            ...(url ? { gbpCallToActionType: "LEARN_MORE", gbpCallToActionUrl: url } : {}),
        }
    }
    return undefined
}

const controlsKey = (controls: Record<string, string> | undefined): string =>
    controls ? JSON.stringify(Object.entries(controls).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : ""

/** Groups posts that share their controls into requests of at most 15 posts, keeping their order. */
export const planRequests = <Tag>(
    posts: PlannedPost<Tag>[],
    status: PostStatus,
    approvalStatus: ApprovalStatus | undefined,
): PlannedRequest<Tag>[] => {
    const groups = new Map<string, PlannedPost<Tag>[]>()
    for (const post of posts) {
        const key = controlsKey(post.controls)
        const group = groups.get(key)
        if (group) group.push(post)
        else groups.set(key, [post])
    }

    const requests: PlannedRequest<Tag>[] = []
    for (const group of groups.values()) {
        for (let start = 0; start < group.length; start += MAX_POSTS_PER_REQUEST) {
            const chunk = group.slice(start, start + MAX_POSTS_PER_REQUEST)
            const controls = chunk[0]?.controls
            requests.push({
                tags: chunk.map(post => post.tag),
                body: {
                    posts: chunk.map(post => post.input),
                    status,
                    ...(approvalStatus ? { approvalStatus } : {}),
                    ...(controls ? { controls } : {}),
                },
            })
        }
    }
    return requests
}
