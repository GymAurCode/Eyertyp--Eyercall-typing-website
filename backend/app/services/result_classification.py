from sqlalchemy import and_, exists, or_

from app.models import PersonalBest, TestResult


def demo_result_condition():
    return or_(
        TestResult.is_synthetic.is_(True),
        TestResult.synthetic_batch_id.is_not(None),
    )


def verified_personal_best_filter(query):
    """Keep cached PB rows whose source result is not synthetic or batch-seeded."""
    return query.filter(
        ~exists().where(
            and_(
                TestResult.id == PersonalBest.result_id,
                demo_result_condition(),
            )
        )
    )
