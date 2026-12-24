from collections import Counter

# TartanConnect's event labels that say what a club is about, in plain words. The rest are about one event: its audience, format or food.
TOPICS = {
    "Academic": "Academics",
    "Art": "Art",
    "Campus Tradition": "Campus traditions",
    "Career Recruiting": "Careers",
    "Community Engagement": "Community",
    "Competition": "Competitions",
    "Cultural": "Culture",
    "Dance": "Dance",
    "Diversity": "Diversity",
    "Engineering": "Engineering",
    "Entertainment": "Entertainment",
    "Fitness": "Fitness",
    "Gaming": "Games",
    "Music": "Music",
    "Outdoors": "Outdoors",
    "Performance": "Performance",
    "Professional": "Careers",
    "Religious / Spiritual": "Faith",
    "Social": "Social",
    "Speaker / Lecture": "Talks",
    "Sports / Recreation": "Sports",
    "Technology": "Technology",
    "Wellness": "Wellness",
}
TOPICS_PER_CLUB = 3


def club_topics(descriptions: list[str]) -> list[str]:
    """What most of a club's kinds of events are labeled with, most common first. `descriptions` has each different description of its events once, so that a weekly meeting does not outvote the rest. The TartanConnect import fills them with labels: "Art, Free Food"."""
    counts = Counter(
        topic
        for description in descriptions
        for topic in {
            TOPICS[label] for label in description.split(", ") if label in TOPICS
        }
    )
    common = [topic for topic, n in counts.items() if n > len(descriptions) / 2]
    return sorted(common, key=lambda topic: (-counts[topic], topic))[:TOPICS_PER_CLUB]
