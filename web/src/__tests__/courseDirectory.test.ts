import { expect, it, vi } from "vitest";
import { api } from "../app/utils/api/api";
import { getCourseDirectory } from "../app/utils/api/organizations";

it("unpacks the week of every section", async () => {
  const sections = [
    [0, 1, [["24", 570, 650]]],
    [1, 0, [["0", 510, 585]]],
  ];
  vi.spyOn(api, "get").mockResolvedValue({
    data: {
      semester: "Spring_27",
      campuses: ["Pittsburgh, Pennsylvania", "Doha, Qatar"],
      courses: [[694, "15-122", "Principles", sections]],
    },
  });

  expect(await getCourseDirectory()).toEqual({
    semester: "Spring_27",
    courses: [
      {
        org_id: 694,
        number: "15-122",
        name: "Principles",
        sections: [
          {
            campus: "Pittsburgh, Pennsylvania",
            is_lecture: true,
            meetings: [{ days: [2, 4], start: 570, end: 650 }],
          },
          {
            campus: "Doha, Qatar",
            is_lecture: false,
            meetings: [{ days: [0], start: 510, end: 585 }],
          },
        ],
      },
    ],
  });
});
