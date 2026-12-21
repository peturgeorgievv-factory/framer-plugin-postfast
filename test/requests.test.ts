import { describe, expect, it } from "vitest"
import { controlsFor, planRequests, type PlannedPost } from "../src/lib/requests"

const post = (tag: string, controls?: Record<string, string>): PlannedPost<string> => ({
    tag,
    input: { content: tag, socialMediaId: tag, scheduledAt: "2026-12-22T09:00:00.000Z" },
    ...(controls ? { controls } : {}),
})

describe("controlsFor", () => {
    it("sets a Pinterest board and links the pin to the item", () => {
        expect(controlsFor({ id: "p", platform: "PINTEREST", pinterestBoardId: "123" }, "https://example.com/blog/a")).toEqual({
            pinterestBoardId: "123",
            pinterestLink: "https://example.com/blog/a",
        })
    })

    it("sets a Business Profile location with a Learn more button", () => {
        expect(
            controlsFor(
                { id: "g", platform: "GOOGLE_BUSINESS_PROFILE", gbpLocationId: "accounts/1/locations/2" },
                "https://example.com/blog/a",
            ),
        ).toEqual({
            gbpLocationId: "accounts/1/locations/2",
            gbpCallToActionType: "LEARN_MORE",
            gbpCallToActionUrl: "https://example.com/blog/a",
        })
    })

    it("leaves the link out when the item has none", () => {
        expect(controlsFor({ id: "p", platform: "PINTEREST", pinterestBoardId: "123" }, "")).toEqual({
            pinterestBoardId: "123",
        })
    })

    it("needs nothing for other networks", () => {
        expect(controlsFor({ id: "x", platform: "X" }, "https://example.com")).toBeUndefined()
    })
})

describe("planRequests", () => {
    it("keeps posts with different controls apart", () => {
        const requests = planRequests(
            [post("x"), post("p1", { pinterestBoardId: "1" }), post("li"), post("p2", { pinterestBoardId: "2" })],
            "SCHEDULED",
            "PENDING_APPROVAL",
        )
        expect(requests.map(request => request.tags)).toEqual([["x", "li"], ["p1"], ["p2"]])
        expect(requests[0]?.body).toMatchObject({ status: "SCHEDULED", approvalStatus: "PENDING_APPROVAL" })
        expect(requests[0]?.body.controls).toBeUndefined()
        expect(requests[1]?.body.controls).toEqual({ pinterestBoardId: "1" })
    })

    it("splits more than 15 posts", () => {
        const posts = Array.from({ length: 31 }, (_, index) => post(`a${index}`))
        expect(planRequests(posts, "SCHEDULED", "APPROVED").map(request => request.body.posts.length)).toEqual([15, 15, 1])
    })

    it("sends drafts without an approval status", () => {
        const [request] = planRequests([post("x")], "DRAFT", undefined)
        expect(request?.body.status).toBe("DRAFT")
        expect(request?.body).not.toHaveProperty("approvalStatus")
    })
})
