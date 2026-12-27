"""The language models of ScottyLabs, behind one address that speaks the format of OpenAI."""

import base64
import json
import logging
import os

import requests

log = logging.getLogger(__name__)

# Reads pictures, and costs a fraction of a cent for one.
MODEL = "gpt-6-luna"
# Cloudflare turns away clients without a name.
HEADERS = {"User-Agent": "cmucal/1.0"}
TIMEOUT_SECONDS = 45


class Unavailable(Exception):
    """There is no key here, or no usable answer."""


def picture(jpeg: bytes) -> dict:
    data = base64.b64encode(jpeg).decode()
    return {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{data}"}}


def ask(task: str, content: list[dict], schema: dict) -> dict:
    """An answer that has the form of `schema`. What it says still has to be checked: `content` can be from anyone."""
    address, key = os.getenv("LITELLM_BASE_URL"), os.getenv("LITELLM_API_KEY")
    if not address or not key:
        raise Unavailable("LITELLM_BASE_URL and LITELLM_API_KEY are not set")
    try:
        response = requests.post(
            f"{address.rstrip('/')}/chat/completions",
            headers={**HEADERS, "Authorization": f"Bearer {key}"},
            timeout=TIMEOUT_SECONDS,
            json={
                "model": MODEL,
                "max_tokens": 3000,
                "messages": [
                    {"role": "system", "content": task},
                    {"role": "user", "content": content},
                ],
                "response_format": {
                    "type": "json_schema",
                    "json_schema": {"name": "answer", "strict": True, "schema": schema},
                },
            },
        )
        response.raise_for_status()
        answer = json.loads(response.json()["choices"][0]["message"]["content"])
    except (
        requests.RequestException,
        KeyError,
        IndexError,
        TypeError,
        ValueError,
    ) as error:
        raise Unavailable(type(error).__name__) from error
    if not isinstance(answer, dict):
        raise Unavailable("Not an object")
    return answer
