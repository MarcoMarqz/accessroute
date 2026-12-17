"""Development entry point; accepts standard preview host/port arguments."""
import argparse
import uvicorn

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8000)
    args, _ = parser.parse_known_args()
    uvicorn.run('app.main:app', host=args.host, port=args.port)
