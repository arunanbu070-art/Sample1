import os
from app import create_app

config_name = os.getenv('FLASK_ENV', 'dev')
app = create_app(config_name)

if __name__ == '__main__':
    # Running locally without gunicorn/uwsgi
    app.run(host='0.0.0.0', port=5001, debug=(config_name == 'dev'))
