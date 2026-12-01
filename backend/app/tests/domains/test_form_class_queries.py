"""My class runs a fixed number of queries, however big the class (CHANGE H, Phase 9).

Behaviour: opening My class and its broadsheet costs the same number of
database queries for a class of 2 pupils as for a class of 8, so a big class
does not mean a slow page. Found by the Phase 9 sweep: the page took 31
seconds on a slow database and the proxy gave up at 30. All data is fictional.
"""

from collections.abc import Generator
from contextlib import contextmanager
from typing import Any

from fastapi import FastAPI
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.tests.domains.test_form_class import app, as_, fast_hashing, gmc, send
from app.tests.factories import add_student_subject, create_student, enrol

__all__ = ["app", "fast_hashing", "gmc"]


@contextmanager
def counted(session: Session) -> Generator[list[str]]:
    """Every SQL statement run on the test connection while inside the block."""
    statements: list[str] = []
    connection = session.connection()

    def note(*args: Any) -> None:
        statements.append(str(args[2]))

    event.listen(connection, "before_cursor_execute", note)
    try:
        yield statements
    finally:
        event.remove(connection, "before_cursor_execute", note)


def add_pupils(session: Session, gmc: dict[str, Any], how_many: int) -> None:
    year = (
        session.connection()
        .exec_driver_sql(
            "select session_id from terms where school_id = %(s)s and is_active",
            {"s": gmc["school"]},
        )
        .scalar_one()
    )
    for n in range(how_many):
        student = create_student(
            session, gmc["school"], f"GMC/2026/{100 + n}", "Okafor", f"Pupil{n}"
        )
        enrolment = enrol(session, gmc["school"], student, year, gmc["arm_a"])
        for subject in (gmc["maths"], gmc["english"]):
            add_student_subject(session, gmc["school"], enrolment, subject)


def queries_for(app: FastAPI, session: Session, url: str) -> int:
    tunde = as_(app, "tunde.adebayo")
    send(tunde, "GET", url)  # warm up: defaults and the term structure are saved once
    with counted(session) as statements:
        status, _ = send(tunde, "GET", url)
    assert status == 200
    return len(statements)


def test_my_class_costs_the_same_for_a_bigger_class(
    app: FastAPI, gmc: dict[str, Any], db_session: Session
) -> None:
    urls = (f"/form-class/{gmc['arm_a']}", f"/form-class/{gmc['arm_a']}/broadsheet")
    small = {url: queries_for(app, db_session, url) for url in urls}
    add_pupils(db_session, gmc, 6)
    big = {url: queries_for(app, db_session, url) for url in urls}
    print("\nqueries with 2 pupils:", small, "\nqueries with 8 pupils:", big)
    assert big == small
