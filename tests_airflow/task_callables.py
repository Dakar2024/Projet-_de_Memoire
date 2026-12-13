"""Accès typé aux fonctions des tâches TaskFlow, que les tests appellent sans planificateur."""
from __future__ import annotations

from collections.abc import Callable
from typing import Any

from airflow.providers.standard.operators.python import PythonOperator
from airflow.sdk import DAG


def task_callable(dag: DAG, task_id: str) -> Callable[..., Any]:
    """Fonction Python d'une tâche `@task` ; `get_task` ne renvoie qu'un opérateur générique."""
    task = dag.get_task(task_id)
    assert isinstance(task, PythonOperator)
    return task.python_callable
