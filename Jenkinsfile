
pipeline {
    agent any

    options {
        timestamps()
    }

    environment {
        APP_URL = 'http://localhost:8080'
    }

    stages {

        stage('Checkout') {
            steps {
                echo 'Checking out CloudPulse source code...'
                checkout scm
            }
        }

        stage('Docker Check') {
            steps {
                bat 'docker version'
                bat 'docker compose version'
            }
        }

        stage('Validate Compose') {
            steps {
                echo 'Validating Docker Compose configuration...'
                bat 'docker compose config -q'
            }
        }

        stage('Build') {
            steps {
                echo 'Building CloudPulse application...'
                bat 'docker compose build cloudpulse-app'
            }
        }

        stage('Deploy') {
            steps {
                echo 'Deploying CloudPulse stack...'
                bat 'docker compose up -d'
            }
        }

        stage('Verify Deployment') {
            steps {
                echo 'Checking application health...'

                bat '''
                    docker compose exec -T cloudpulse-app node -e "
                    require('http').get('http://127.0.0.1:8080/healthz', (res) => {
                        console.log('HTTP Status:', res.statusCode);
                        process.exit(res.statusCode === 200 ? 0 : 1);
                    }).on('error', (err) => {
                        console.error(err.message);
                        process.exit(1);
                    });
                    "
                '''
            }
        }

        stage('Container Status') {
            steps {
                bat 'docker compose ps'
            }
        }
    }

    post {
        success {
            echo 'CloudPulse deployment successful!'
        }

        failure {
            echo 'CloudPulse pipeline failed. Check the console logs.'
        }
    }
}

