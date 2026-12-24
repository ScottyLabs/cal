import pytest

from app.utils.topics import club_topics


@pytest.mark.parametrize(
    "descriptions, topics",
    [
        ([], []),
        # Audience, format and typed-in labels are not topics, nor are words in a sentence.
        (["Open to Non-Members, Free Food, PINK PANTHER EDITION"], []),
        (["Come make Art with us, Music too"], []),
        (["Religious / Spiritual, All Students ( Undergraduate and ..."], ["Faith"]),
        # Most have to agree, half is not enough.
        (["Music, Art", "Music, Dance", "Gaming"], ["Music"]),
        (["Fitness, Outdoors", "Art, Engineering"], []),
        # Two labels for one topic count once.
        (
            ["Career Recruiting, Professional", "Social", "Social, Free Food"],
            ["Social"],
        ),
        (["Art, Dance, Music, Social"], ["Art", "Dance", "Music"]),
    ],
)
def test_topics_cover_most_kinds_of_events(descriptions, topics):
    assert club_topics(descriptions) == topics
